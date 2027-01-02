# 19 — Sync protocol appendix (normative proposal)

*Status: design proposal for M3; not implemented. All endpoints live under the
optional self-hosted server `/api/v1` and require an authenticated device
session for profile data. Synthetic examples only; no production hostnames.*

## 1. Model

### 1.1 Entities and fields

A sync entity is a typed JSON object identified by `entityType` + `entityId`
(stable, never reused). Arrays/collections inside entities use item identity
fields (set `setId`, block `blockId`, ingredient `id`, measurement/bodyweight
entry `id`, goal `id`, etc.) so merging operates at field/item granularity,
not whole arrays when items are independently editable. Each entity carries:

```json
{
  "entityType": "strengthSession",
  "entityId": "session:act_123:4:mon:strength",
  "schemaVersion": 1,
  "fields": {
    "status": "...",
    "sets": { "value": [ ... ], "version": { "device": "dev_phone", "counter": 42 } },
    "notes": { "value": "...", "version": { "device": "dev_desktop", "counter": 17 } }
  },
  "deleted": false,
  "updatedBy": "dev_desktop",
  "serverSeq": 1842
}
```

Server stores the merged entity state plus per-field version metadata. Clients
may send patches:

- `set` field/item path with value + base version (base = version(s) client
  observed for that path) + new client counter (per-device monotonic Lamport
  counter persisted in sync store; increments on every local mutation; not wall
  clock).
- `deleteEntity` → tombstone (deleted=true, deletedBy, deletedClock, serverSeq).
- `setAdd`/`setRemove` for identified collection items where supported by the
  entity codec, avoiding array LWW.
- `resolveConflict` referencing a conflict id + chosen candidate(s) → server
  produces normal operations (or resolution record) with new sequence.

### 1.2 Causal/conflict rules

Server receives op with `baseVersion` for target field/item:

1. No existing field version (new field/entity): accept.
2. `baseVersion` equals current field version (client saw latest): accept,
   bump field version to new lamport `{device, counter}`.
3. Current field version is an ancestor of the incoming op (client has seen
   it in its vector/base ancestry) → accept; incoming causally newer.
4. Incoming op's base is causally newer than current (stale/out-of-order) →
   reject as `stale-base` and include current server state; client rebases
   unchanged local intent if non-conflicting.
5. Concurrent: neither causally dominates and both changed field from same
   ancestor:
   - **Different fields/items** → merge both automatically (no conflict record
     needed; receipt notes merged).
   - **Same field with identical serialised value** → coalesce/no conflict.
   - **Same field with different values** → create `conflict` record storing
     both candidates (value, deviceId, clock, clientTime metadata, opId) and
     mark entityField/interaction as `conflicted`; server does not pick a
     winner. Clients see conflict on next pull; entity retains last accepted
     base value until resolved or each client shows its own local candidate with
     “needs review”. Resolution op chooses candidate A/B/both (if type supports
     alternative list) and bumps version with server-recorded resolver device
     clock/counter; conflict marked resolved and receipt records what changed.
   - **Active workouts have stricter protection** in §6.
6. Multi-field ops in one batch are atomic per `opId` logically; server
   processes sequential deterministic order and returns per-op result. A batch
   failure never leaves duplicate/partial entity writes: transaction per batch
   or per op with idempotency record.

Version representation: per-device Lamport counters + version vectors (device →
counter) for causal ancestry; initial implementation may use server sequence
snapshots as ancestor token if vector complexity is bounded, but conflicts must
never be decided by wall clock or last-arrival at server. Owner decision D12
may choose simplified field-version + `baseSeq` causality per entity; preserve
the invariant: concurrent same-field edits are not silently overwritten.

## 2. Endpoints (proposed)

All JSON UTF-8; authenticated with `Authorization: Bearer <device-token>` (Android)
or secure HttpOnly session cookie + CSRF token (browser). Responses never cache
profile data; HTTPS only.

| Method/path | Purpose |
| --- | --- |
| `GET /api/v1/health` | Public minimal `{ok, version, time}`; no profile/user counts/secrets (container healthcheck) |
| `GET /api/v1/meta` | Authenticated? or public minimal server name/version/protocol min version; for client compatibility check |
| `POST /api/v1/auth/pair` | Exchange one-time pairing code (+ device name/kind/public key info) for device session token; rate-limited/single-use/expiry; returns profile summary + token |
| `GET /api/v1/auth/session` | Validate session/current profile/devices? |
| `POST /api/v1/auth/logout` | Revoke current session/token |
| `POST /api/v1/auth/passkey/...` | WebAuthn registration/authentication options/verify (browser/admin flows) |
| `POST /api/v1/auth/password` | Password fallback login (HTTPS, rate-limited) |
| `GET /api/v1/devices` | List own devices/sessions with metadata |
| `DELETE /api/v1/devices/:id` | Revoke a device/session (immediate) |
| `GET /api/v1/sync/pull?since=<seq>&cursor=<opaque>&limit=<n>` | Paginated changes since client `lastSeq`; returns entity patches/tombstones/conflicts/receipts + `latestSeq`,`hasMore`,`nextCursor` |
| `POST /api/v1/sync/push` | Batch ops `{deviceId, clientCounter, ops:[...]}`; returns per-op result + assigned seq/unresolved conflict ids; idempotent per opId |
| `POST /api/v1/sync/resolve` | Resolve conflict id with choice (`desktop`/`android`/`both`/explicit values) → new version/seq; idempotent operation id |
| `GET /api/v1/sync/conflicts` | List open/resolved conflicts for profile |
| `GET /api/v1/sync/receipt?since=...` | Optional summary metadata for UI (also derived from pull/push responses) |
| `PUT /api/v1/blobs/:sha256` | Resumable upload chunks/metadata; verify size+sha256; profile-scoped reference; content-addressed; quota limits |
| `GET /api/v1/blobs/:sha256` | Download blob (authenticated, profile-scoped reference check); supports range/resume; ETag |
| `POST /api/v1/food/lookup` | Optional consented proxy to configured provider (no profile/diary fields accepted; rate-limited; cached) |
| `POST /api/v1/admin/...` | Local/admin CLI or authenticated admin for profile backup/export/restore/maintenance; local CLI preferred for disaster recovery |

Response semantics:

- `push` returns `{results:[{opId,status:'accepted'|'duplicate'|'conflict'|'stale-base'|'rejected', serverSeq?, conflictId?, error?}], latestSeq}`. A duplicate `opId` returns the original stored result (no reapply). `rejected` includes machine code/reason (payload too large, unsupported type/schema, forbidden entity, validation).
- `pull` returns ordered change records with entity id/type, field/item patches or full snapshot after conflict, tombstone flag, serverSeq, schemaVersion. Client applies idempotently and commits `lastSeq` only after successful durable local apply (batch transaction/cursor).
- No endpoint accepts whole-profile `appState` replacement except explicit admin restore/export flows; sync is entity operations.

## 3. Blobs

- Blob key `sha256:<hex>`; content-addressed immutable. Upload session/chunks with
  content-length/hash checks, max size per type (routes/streams/photos), quota
  per profile/server; resumable from server-confirmed offset; interrupted
  uploads expire/cleanup; commit only on full verify; client entity references
  `{sha256,size,mime,kind}`.
- Profile-scoped reference table prevents one profile downloading another's
  blob even with guessed hash (server checks entity ownership/reference);
  deletes use reference counts/tombstones; GC queued after backing up/retention.
- Not all blobs auto-sync: appearance backgrounds and food packs local-only;
  Garmin credentials never blobs (secret store only). Routes/photos/streams can
  be toggled per category (owner decision); UI clearly shows bytes/pending.

## 4. Entity codecs (initial list)

Codecs are pure mapping functions between existing/new appState entities/
IndexedDB blobs and sync entity JSON; each has schemaVersion, stable id
derivation, field paths, validation/sanitisation, size bounds, and tests.
Initial entity types (names illustrative until implementation):

`profile`, `settingsProfile` (synced preferences subset), `program`, `routine`,
`routineFolder`, `activation`, `weekMetadata`, `strengthSession` (includes
sets/snapshots/overrides/contexts), `runSession`, `manualActivity`,
`activityRecording` (metadata only; streams as blobs), `activityTitle`,
`bodyweightEntry`, `measurementEntry`, `goal`, `trainingMaxRecord`,
`nutritionEntry`, `nutritionTargets`, `recipe`, `customFood`,
`nutritionWaterDay`, `coachingDecision`, `progressPhotoMetadata` (+ blob ref).

Legacy records without explicit IDs receive **deterministic ID assignment at
the migration that enables sync entities** (or first sync mapping) based on
stable immutable facts (slot/source/date/sequence in stored order), never random
per sync; tests ensure two devices derive identical ids for identical history
and ids never change. History display unchanged.

## 5. Tombstones, duplicates and restore

- Delete creates tombstone `{entityType, entityId, deletedBy, clock, serverSeq,
  reason?}`; retention retends tombstones (not eagerly purged; compact after
  long retention only with all-device acknowledgement/epoch).
- Recreating same id after delete is allowed only for Undo restore with newer
  clock; distinct new record uses new id.
- Restoring a server backup introduces new `epoch`/generation (or server
  advertises restore marker)+seq; connected clients do **not** treat rollback
  as ordinary pull (would resurrect stale state). Protocol: server increments
  `generation` on restore; client seeing new generation performs reconciliation:
  keep local unsynced changes, fetch full entity index/manifest, merge into
  server as operations obeying tombstones unless user explicitly confirms
  restore; no silent resurrection/deletion. Until resolved, client shows
  “Server restored — review sync” state.
- Duplicate prevention: server entity identity unique; opId receipt unique per
  device/profile; blob content-addressed; import/merge uses stable ids; same
  date/name does not mean same entity (same-day activities remain distinct).

## 6. Active workout and programme-change protection

1. An active strength session is an entity with `lifecycle: active` and a
   device owner/lease metadata + local draft fields. Server accepts incremental
   set/effort/notes updates from the active device. Field-level edits from
   another device to the **session entity** while active are not auto-merged
   into live sets; they are held as conflict/proposal and shown only after
   finish/discard or explicit resolution.
2. Plan/programme entity edits (desktop plan editor) do not rewrite active
   session entity/snapshots: active session contains immutable resolved snapshot
   (existing `sessionSnapshots` contract); plan changes update programme entity
   fields; session completion stores finished session entity; sync preserves
   both. Any reconciliation of plan vs active session occurs through existing
   session-scoped override/effective-preview rules, never overwriting sets.
3. Finishing a session (finished record/tombstone protection): once `finished`
   with newer clock, an older active draft from another device cannot replace
   it; server detects stale active overwrite and rejects/creates conflict; no
   deleted finished workout from older snapshot unless explicit user action.
4. If two devices both have active drafts for same occurrence: both preserved;
   no automatic merge; conflict UI explains; one can be chosen/finished or one
   discarded; local drafts remain safe until user resolves. Tapping notification
   return on Android resumes local active draft without waiting for server.
5. Sync never blocks/restarts timer, rest notification, set focus or logging;
   pending operations enqueue silently and show status when idle; disconnect
   leaves active session fully local.

## 7. Compatibility and flow control

- `minClientProtocol`/`entity schemaVersion`: client sends protocol version;
  server response includes `serverProtocol`/supported entity versions;
  unsupported newer entity stored by server is returned to older client as
  opaque and unsafe for write editing (client blocks editing/sync that entity
  with “update app” notice) rather than silently dropping fields.
- Schema migrations local before sync; server app version upgrade backup and
  migration; old client + new server: maintain backward compatibility for
  entity fields created before; unknown fields preserved (server stores full
  entity fields; old clients don't send/alter unknown fields).
- Batch limits: max ops/request (e.g. 200–500), max JSON body (e.g. 1–2 MB),
  max field/string lengths, max entity size; paginated pull with cursor/limit;
  backpressure/retry-after; server rate limits per device; idempotent retries.
- Sync receipt fields: `startedAt`, `finishedAt`, `uploaded`, `downloaded`,
  `skipped`, `mergedFields`, `conflictsOpened`, `conflictsResolved`,
  `blobsUploaded/downloaded`, `pending`, `errors[]`; UI shows truthful partial
  results.

## 8. Error taxonomy (client-visible)

| Code | Meaning / client behaviour |
| --- | --- |
| `unauthenticated` / `session-revoked` | Stop sync, keep local data, ask re-pair/login; no automatic retry storm |
| `forbidden-profile` | Refuse; security event; no data exposure |
| `validation-failed` / `payload-too-large` | Do not retry unchanged; surface error with item/field; keep local pending |
| `unsupported-schema` | Block that entity sync with update-app message; continue others |
| `stale-base` | Refresh/base rebase locally; retry once; if still stale surface conflict |
| `conflict` | Store conflict id; show review UI; no overwrite |
| `rate-limited` / `retry-after` | Backoff respecting header; no busy loop |
| `server-unavailable` / network | Offline queue; retry on reconnect/backoff; UI “Offline — N pending” |
| `restore-epoch-mismatch` | Enter restore reconciliation mode; never drop local silently |

## 9. Test vectors required

- Two devices edit different fields of same session → both merge, no conflict.
- Two devices edit same field from same base → conflict with both values; resolve A/B/both; undo/reverse; sync to other device.
- Same op retried after timeout → single stored change, duplicate response.
- Device clock ahead/behind 1 day → identical conflict/merge outcome; timestamps displayed as metadata only.
- Delete on A while offline; edit on B while offline → tombstone+edit conflict/restore rules; no silent resurrection; explicit resolution.
- Active session on A + plan edit on B → active sets untouched; plan change available after finish; finished record not overwritten by older active draft.
- Two active drafts for same occurrence → both preserved/conflict UX; no auto-merge.
- Interrupted blob upload resumes; corrupt chunk rejected; missing blob state honest.
- Restore server backup (older DB/tombstones) → generation change; clients reconcile without silent resurrection/deletion; explicit overwrite path requires confirmation.
- Schema newer entity from a third device → old client shows update message, preserves unknown fields/local edits not lost.
- Cross-profile token attempts to pull/push/blob → 403; no metadata leak.
- Partial batch (some ops invalid/conflict, others accepted) → per-op result, retry only failed, no duplicates.
- Disconnect → local logging continues; reconnect re-pairs and pushes pending queue idempotently.
