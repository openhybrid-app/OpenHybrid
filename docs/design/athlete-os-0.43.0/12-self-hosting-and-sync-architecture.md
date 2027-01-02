# 12 — M3: Optional self-hosting and synchronisation architecture

*Status: proposed architecture only — no server, auth, sync or deployment is
implemented in M0. Prototype evidence: `12-server-setup-*`, `13-sync-status-*`,
`14-conflict-*`; machine-readable protocol in
[19-sync-protocol-appendix.md](19-sync-protocol-appendix.md). Security and
threat model in [13-privacy-security-threat-model.md](13-privacy-security-threat-model.md).*

## 1. Goals and non-goals

**Goals:** let an athlete optionally host OpenHybrid on their own home server
(Debian-based/Docker Compose) to open the same athlete profile on desktop/
tablet while training offline on Android; sync automatically when reconnected;
retain full ownership; keep standalone PWA/APK fully functional without any
server; support multiple isolated household profiles; secure auth/pairing/
sessions; resilient offline-first sync; consistent verified backups/recovery;
disconnect back to standalone without data loss.

**Non-goals:** no central OpenHybrid cloud service, account service,
subscription, analytics, remote AI, social network or mandatory connection.
Existing WebDAV/Nextcloud backup stays a **backup** mechanism, not live sync;
JSON/encrypted backup/restore remains available with or without server.
Existing standalone users experience no compulsory migration, account, login
or connection prompt.

## 2. Deployment model (recommended)

### 2.1 Single optional container

One container serves both the unchanged staged PWA (`stage-web-root.mjs`
allowlist output: `index.html`, `sw.js`, `js/`, `css/`, assets, notices — no
docs/tests/scripts/dev files) and the private API under `/api/v1`, plus a small
setup page only if needed. The same container can be reached from a browser on
the home server/desktop; Android either uses the standalone APK offline or pairs
to the server URL for sync while continuing to run the same bundled web app.

```yaml
services:
  openhybrid:
    image: ghcr.io/openhybrid-app/openhybrid-server:0.43.0
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:8080"          # publish through reverse proxy / tailnet
    volumes:
      - ./data:/var/lib/openhybrid       # SQLite db, blobs, server config/keys
      - ./backups:/srv/openhybrid/backups
    environment:
      OPENHYBRID_PUBLIC_URL: https://athlete.home.arpa
      OPENHYBRID_BACKUP_RETENTION: 7d,4w,3m
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://localhost:8080/api/v1/health"]
      interval: 30s
```

- **Database:** SQLite in WAL mode (single writer process) for initial release;
  schema version table + append-only server migrations; no Postgres requirement.
  Persistent volume holds `openhybrid.sqlite*`, `blobs/` (content-addressed),
  and server config/secret files with `0600` permissions. SQLite synchronous
  FULL/WAL appropriate; periodic checkpoint; busy timeout; integrity checks.
- **Static PWA serving:** same process/port, strict CSP/headers matching
  production `_headers`, `Service-Worker-Allowed`/no-cache for `sw.js`,
  immutable hashed asset handling, SPA hash routes require no server rewrite,
  `/api/v1/*` excluded from static cache; service worker scope unchanged and
  works offline after first load. Serve only allowlisted staged files; no
  directory listing or path traversal.
- **Multi-arch:** build/publish images for `linux/amd64` and `linux/arm64`
  (Raspberry Pi 4/5, mini PC, Synology Docker, Debian VM). Healthcheck,
  non-root container user, read-only root filesystem if practical, writable
  volumes only for data/backups, graceful SIGTERM with SQLite checkpoint.
- **Reverse proxy/HTTPS:** documented examples for Caddy/Traefik/nginx and
  Tailscale/local HTTPS. WebAuthn requires HTTPS outside `http://localhost`;
  compose publishes on loopback by default and docs explain LAN HTTPS. Password
  fallback over HTTPS only; never accept cleartext credentials over LAN unless
  localhost.
- **Resources:** target 1 vCPU / 512 MB RAM / base image + data modest for a
  single athlete (see budgets doc); blobs scale storage with routes/photos;
  no external services required for core server.
- **Optional external lookup proxy:** server can be configured with a food
  provider (e.g. USDA API key or OFF User-Agent/proxy) so clients don't need
  credentials; disabled by default; lookup carries no profile/diary data.

### 2.2 Technology options (decision D11)

| Option | Pros | Cons / risks | Verdict |
| --- | --- | --- | --- |
| **Node.js 22 LTS + TypeScript/ESM server, SQLite, Fastify (or minimal HTTP), SimpleWebAuthn, Argon2id (`@node-rs/argon2`/`argon2`), content-addressed blob dir** | Same language as app; easy shared codecs/tests; small container; mature WebAuthn/SQLite libs with prebuilt amd64/arm64 binaries; Fastify static plugin/CSP; good Docker support | Adds server runtime/dependencies outside PWA (runtime PWA remains vanilla); native module builds must be verified on arm64; Node image size can be ~150MB | **Recommended** — keep PWA runtime dependency-free; server is a separate deployable; pin deps/lockfile and audit licences/vulns |
| Go single binary (like Lyftr) + SQLite | Very small image, static binary, multi-arch easy, low memory | Second language/toolchain in repo; WebAuthn/argon2/SQLite libraries need evaluation; separate test ecosystem | Viable alternative if image size/single-binary is prioritised; owner decision |
| Python/FastAPI + SQLite | Fast to write, WebAuthn libs exist | Second runtime; dependency/security surface; heavier image; deployment variance on arm64 | Not recommended |
| Existing WebDAV/Nextcloud only (no server) | Zero new backend | Not entity-level sync; whole-file conflicts/corruption; no per-entity conflict UX/active-workout protection; slow large files; can't enforce profile isolation/pairing semantics | Rejected as *sync* (kept as **backup** option) |

Recommended stack details:

- Node.js 22 LTS (engine pin matching project Node 20.19+/22.12+; container
  uses 22 LTS).
- SQLite driver: `better-sqlite3` (synchronous, mature prebuilds) or Node
  built-in `node:sqlite` if stable in chosen runtime; evaluate prebuilt
  availability for `linux/amd64` and `linux/arm64`; fallback source build in CI
  image if needed. No ORM required; small query layer + migrations.
- WebAuthn: `@simplewebauthn/server` (established library; do not invent
  cryptography). Passkey registration/authentication with challenge TTL, RP ID
  from configured public URL, origin verification, user verification preferred,
  credential counter tracking.
- Password fallback: Argon2id via maintained library
  (`@node-rs/argon2` prebuilt or `argon2`); parameters per current OWASP
  guidance (memory/time/parallelism recorded with hash, rehash on login if
  policy changes); minimum length check/breach list optional offline, never
  numeric-only; rate limit/backoff.
- Session/device tokens: 256-bit random generated with `crypto.randomBytes`,
  stored server-side only as SHA-256 hash plus metadata; compare constant-time;
  cookie `HttpOnly; Secure; SameSite=Strict/Lax` with CSRF token/double-submit
  for browser mutations, or Android sends Authorization header; short-lived
  session + rotating/refresh model or long-lived revocable device token stored
  in Android Keystore/web storage with expiry; revocation deletes/invalidates
  session.
- Pairing: one-time code (e.g. 8 chars from unambiguous alphabet, ~10 min TTL,
  single use, stored hashed, max attempts, bound to initiating profile and
  optional device name) + QR encoding the server URL + code; user verifies
  server hostname/fingerprint/name on both devices; no default/shared code.
- Validation: schema validation with strict limits/size caps, JSON depth/size
  limits, constant-time/auth middleware order, rate limiting, no sensitive
  logging.
- No framework in PWA runtime; server dependencies are separate and reviewed.

## 3. Profiles, authentication and access

- **Local profiles:** server stores profiles (athlete display name, optional
  avatar, preferences minimal); household admin can create/disable/delete
  profiles; each profile has isolated entities/blobs/backups with profile_id in
  every table and queries enforced server-side; cross-profile tests are
  mandatory. No shared default profile/credentials.
- **Roles:** first-run bootstrap admin (setup token printed once to container
  logs/local console, 30 min expiry, single use; or local CLI command inside
  container) creates server admin and first profile. Admin can create household
  members; member has only own profile; optional read-only share? Not in 0.43
  scope; no cross-profile sharing.
- **Login:** passkeys (WebAuthn) primary; password fallback enabled per server
  policy/configuration with Argon2id; recovery codes (one-time, hashed) shown
  once at setup/passkey creation; local admin CLI can reset credentials on the
  home server (documented; no email/cloud dependency; optional SMTP not
  required). Session management UI lists active sessions/devices with
  last-seen/revoke.
- **Pairing device:** existing authenticated desktop/admin generates one-time
  code/QR; Android/web enters code → server exchanges for device session token
  bound to profile+device id+name → both sides show success; token stored in
  Android Keystore/secure storage; web session cookie/token stored
  browser-scoped; no credentials in URL after exchange; code expires/single-use.
- **Sessions/revocation:** device list shows name/kind/last sync/current; revoke
  invalidates token immediately and rejects further sync; local unsynced data
  remains on revoked device; admin can revoke all sessions; logout local option.
- **TLS/security:** HTTPS required for passkeys and recommended everywhere;
  HSTS/headers; no default passwords; rate limit login/pairing/sync; lockout/
  backoff; CSRF protection; origin checks; CSP matches PWA; no open registration
  by default (admin invites/chosen local profiles).

## 4. Synchronisation protocol (summary)

Normative details and endpoint shapes are in
[19-sync-protocol-appendix.md](19-sync-protocol-appendix.md). Key decisions:

- **Not whole-state LWW.** Each logical entity is exchanged as explicit
  operations with stable identity; independent fields merge; same-field
  concurrent edits are preserved as conflicts requiring an explicit user
  choice. Server assigns a monotonically increasing sequence (`seq`) so device
  wall clocks never decide winners.
- **Client outbox:** local mutation owners enqueue immutable operations
  (`opId` UUID/idempotency key, entity type/id, field path/op, value/provenance,
  base revision/version vector, deviceId, client counter/lamport clock,
  createdAt metadata not used for conflict resolution, schema entity version).
  Ops are applied locally first (offline-first) and persisted in the local sync
  store; batches include `opId`; retries reuse same `opId` → server dedupes
  (op receipt table) and returns identical result; partial batch responses per
  op.
- **Field-level causal metadata:** each field/entity records version vector/
  lamport `{deviceId, counter}` (or server sequence per field) plus base
  version; server applies op only if base matches current field version or
  merges causally newer; concurrent different fields merge; concurrent same
  field creates a conflict record with both candidate values and does not
  overwrite silently. Collections (sets, entries) use stable item IDs; edits to
  different items merge; same item field concurrent → conflict.
- **Deletions/tombstones:** delete op creates tombstone with sequence and
  deleting device; tombstones propagate and prevent resurrection; Undo/recreate
  same id uses newer revision; restore from backup never resurrects
  tombstoned/deleted records unless explicit “replace/restore deleted” with
  user confirmation/new lineage; server backup retention includes tombstones.
- **Pulls:** client sends `since=lastServerSeq` (+ maybe profile/device/schema
  info); server returns changed entities/fields/conflicts/tombstones/blobs
  manifests in bounded pages with `nextCursor`/`hasMore`, plus current server
  seq. Client applies in order, updates lastSeq only after durable apply/commit;
  interrupted pull retries from last committed cursor (idempotent).
- **Push/pull loop/triggers:** on local change debounce/enqueue; sync on app
  foreground, network return, manual Sync now, after workout finish, periodic
  optional background on Android (respect battery/network; never mid-session
  blocking). Conflicts display without blocking logging; pending queue visible.
- **Active workout protection:** active session entity/draft has special rules
  (below); server does not let an older plan snapshot overwrite it. Offline
  edits on phone continue; desktop edits to plan while session active stay
  pending/draft and apply only when session not active or via explicit preview;
  if two devices edit the same active occurrence, both candidates preserved and
  no automatic winner; finishing session on phone creates immutable finished
  record that never gets overwritten by active draft. Sync never pauses/restarts
  rests or changes inputs.
- **Large blobs (GPS routes, photos, sensor streams):** content-addressed by
  SHA-256; upload small chunks resumable with offset/hash; blob committed only
  when complete and verified; entity references blob manifest metadata
  (sha256, size, mime) not raw bytes; pull downloads lazily/on demand for views
  that need it; missing blob shown honestly and retried; local-only categories
  (appearance backgrounds) excluded. Respect user storage/bandwidth; optional
  per-category sync preferences (e.g. routes/streams/photos on/off) default on
  for training data? Recommend default on for core records and explicit for
  large blobs or ask at setup; owner decision D12.
- **Schema compatibility:** entities carry schema version; server stores/
  validates known entity types/versions and rejects/holds unsupported newer
  schema? Design: server is schema-tolerant for opaque payload fields but
  validates wrapper/ids/size; clients with older app version must not misread
  newer fields (safely ignore unknown fields after migration? prefer server
  reports `minClientVersion`/entity schema and client shows “Update app to sync
  these items” while keeping local data; do not corrupt). Upgrade app runs
  local migrations before sync; server schema migrations versioned with
  pre-migration backup; new server supports older clients gracefully.
- **Partial failure/retry:** per-op results `accepted|duplicate|conflict|
  rejected(reason)|stored`; network failure keeps outbox; retries exponential
  backoff; user-visible pending/error with detail and manual retry; no false
  “all synced” on partial failure; sync receipt enumerates uploaded/downloaded/
  skipped/conflicts/blob progress (prototype shows receipt).
- **Device clock differences:** never use wall clocks for ordering/conflict;
  server sequence + logical counters; display local timestamps labelled as
  device time where relevant; clock skew doesn't cause data loss.
- **Safe disconnect/standalone:** “Disconnect this device” stops sync, clears
  session token, keeps all local records; user can export standalone backup;
  local edits continue offline-only; reconnect requires new pairing; server
  data untouched unless user separately deletes profile. No automatic deletion
  on disconnect.

## 5. Backups and recovery (server)

- **Automatic scheduled backups:** default daily at 02:00 local server time
  (configurable), plus on-demand manual backup before/after upgrades. Consistent
  snapshot of SQLite DB (SQLite online backup / `VACUUM INTO` or `.backup`
  while writing) + attachments/blobs referenced at snapshot; content-addressed
  immutable blobs make DB-point-in-time + referenced blob set consistent;
  capture manifest with schema version, app version, timestamp, checksums,
  entity/blob counts; write atomically then mark complete; failure reported/
  logged/health reflects last successful backup.
- **Retention:** configurable e.g. 7 daily / 4 weekly / 3 monthly (prune only
  after new verified backup); operator docs; disk-space check/warning.
- **Integrity verification:** `PRAGMA integrity_check` (and foreign_key_check),
  checksum manifest, blob existence/sha256 verification sample or full; record
  result; test/verify command/CLI; restore test documented and automated
  in tests (restore into temporary dir, verify DB + blobs + profile login/sync).
- **Manual export/restore:** server admin CLI/API (authenticated) export a
  profile as standard OpenHybrid JSON/encrypted backup compatible with
  standalone import/export; full server backup export/import via CLI/docs;
  restore procedure: stop server → restore DB+blobs from verified backup →
  start server → health/integrity → client sync validates; pre-restore automatic
  safety backup; clear confirmation.
- **Restore semantics vs sync:** restoring an older server backup does not
  silently resurrect tombstones for connected devices. After restore, server
  sequence may be behind clients; clients must reconcile honestly (server
  advertises restore/generation epoch; clients treat unknown sequence/epoch by
  pulling full entity state/conflicts, never silently dropping local newer
  changes). Document explicit “overwrite server with this device” vs merge.
  Client restore from standalone backup into a synced profile similar: new
  imported entities enter outbox; tombstoned/removed entities are not
  resurrected by default; show preview/report.
- **Compatibility:** server profile export uses existing JSON backup format/
  extensions (new schema versions), encrypted backup format reusable; server
  internal backup (SQLite+blobs) is for disaster recovery, not the portable
  backup; docs explain both.
- **Recovery documentation:** disaster recovery runbook: prerequisites, locate
  backup, verify checksums/integrity, restore into fresh volume, start, health
  check, test profile login/sync, rotate secrets if server compromised, revoke
  devices, post-recovery verification checklist.

## 6. UI surfaces and status

- **Server setup** (`#/server` prototype): optional banner (standalone
  untouched), 4 steps Install → Secure access → Profile → Backups, Compose/
  reverse-proxy examples, copy/test connection, health panel, requirements,
  non-routable example host, no default credentials warning.
- **Sync status** (`#/sync`): server host/TLS/last sync/pending counts, sync
  now, active workout protected banner, device list with current/offline
  status and Revoke/Undo-revoke (before next sync), pairing card with
  single-use code + synthetic QR + expiry + generate new, sync receipt table
  per entity type received/downloaded/skipped, backup status/last verified,
  disconnect (keeps local data) danger-quiet with clear copy.
- **Conflict review** (`#/conflicts`): banner “Nothing is overwritten until you
  choose”; cards per unresolved conflict showing field/entity/previous value,
  desktop vs Android candidate with device/time/note, Keep desktop / Keep
  Android / Keep both (when alternatives meaningful), resolved state with Undo;
  protected active session card with lock and no destructive action; summary/
  explanation that different fields merge and clocks don't decide. Available
  mobile reflow.
- **Header:** sync chip only when configured; shows syncing/pending/error/
  conflicts with accessible label; never blocks navigation; tapping opens
  status/conflicts. No error toast spam; quiet persistent state.

## 7. Security and privacy summary (details in doc 13)

- Credentials local-only (Android Keystore/WebView secure storage/browser
  scoped session), never exported/backed up/logged in URLs.
- TLS/HTTPS, strict headers/CSP unchanged, CSRF/origin checks, rate limiting,
  Argon2id/passkeys, hashed tokens/pairing codes, profile isolation in every
  query, blob content validation/size caps/path safety, no directory traversal,
  no arbitrary server-side fetch/SSRF, redacted logs/no sensitive content, no
  telemetry.
- Backups permissions `0600`/dir `0700`; recommend encrypted server disk or
  optional backup encryption; portable profile export supports existing
  encrypted container. No production owner infrastructure contacted in M0 or
  tests.
- Threat model must be reviewed and accepted before M3 implementation; M0
  produces it (doc 13).

## 8. Verification strategy for M3 (when implemented)

- Isolated Docker Compose environment on localhost with synthetic profiles;
  never connect to owner production server/domain.
- Server unit/integration tests: migrations, profile isolation/IDOR attempts,
  auth passkey/password/rate-limit/lockout, pairing expiry/single-use, session
  revoke, CSRF/origin, headers/CSP, static allowlist, path traversal, payload
  limits, blob checksum/resume, backup/retention/integrity/restore (automatic
  restore test), TLS/proxy config lint, healthcheck/startup/graceful stop.
- Client/protocol tests: op idempotency/retry, out-of-order/clock skew,
  field-merge vs conflict, tombstones/restore no-resurrection, active workout
  protection, interrupted upload/download, schema compatibility, large
  routes/photos/streams, disconnect standalone, multi-device browser contexts +
  Android emulator; sync disabled/absent leaves standalone checks green.
- Performance: typical 5-year dataset initial sync timing/size, incremental
  latency, memory/CPU, backup duration; container resource measurements.
- Security: Semgrep/CodeQL/dependency review/audit; dedicated authn/authz tests;
  privacy scans; no secrets committed.
