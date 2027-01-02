# 13 — Privacy, security and threat model

*Status: M0 threat model for owner/security review before any M3 server/sync
implementation. Existing local-first controls remain; no production server or
owner infrastructure was contacted in M0.*

## 1. Data classification

| Class | Examples | Minimum handling |
| --- | --- | --- |
| **Highly sensitive personal health/location** | GPS routes/start-end locations, body photos, bodyweight/measurements/body composition, nutrition diary/targets, wellness/HRV/sleep/resting HR, Health Connect/Garmin data, identity/profile/sex/birth date | Local by default; never uploaded without explicit optional sync/connection; HTTPS only if synced; never logged/analytics; excluded from non-consented export/sync where device-local; deletion/export rights |
| **Personal training records** | Strength sessions/sets/notes, programmes, routines, running history, conditioning/motorsport, activity titles, coaching decisions | Local by default; synced only if user enables server; user-controlled export/backup; never public |
| **Sync/server operational** | Device names, last sync, sync receipts, server profile metadata, session metadata, server logs | Minimal; no IP logging by default; no diary/location/query content in logs; redact tokens |
| **Secrets/credentials** | Garmin API key/token, Health Connect permission state, server session/device tokens, pairing codes, WebAuthn private keys (device/platform), backup password, WebDAV app password | Platform secure storage (Android Keystore/WebAuthn/OS/browser session); never committed/exported/backed up/synced/logged; server stores only hashes where feasible |
| **Optional third-party lookup data** | Food search query/barcode sent to OFF/USDA/search proxy | User-initiated after explicit consent; no diary/profile/device id attached; server proxy preferred when configured; rate-limited/attributed |

## 2. Principles and existing controls to preserve

- **Data minimisation/local-first:** no account/telemetry/central backend by
  default; network surfaces only deliberate/consented (existing OSM map tiles
  consent; Garmin/Health Connect; new optional food lookup and self-hosted
  sync). No behavioural analytics/ads.
- **Existing PWA/web security:** static staging allowlist (`stage-web-root`),
  strict CSP `script-src 'self'`, no inline/remote scripts/fonts, no unapproved
  origins, `_headers` frame-ancestors none/nosniff, Android
  `TrustedOrigin`/`appassets.androidplatform.net`, bridges only on trusted
  origin, external links leave privileged WebView, no arbitrary HTML/unsafe
  URLs. These remain unchanged for static PWA and server-served PWA.
- **Fail-closed validation:** imports/backups/state validated; schema future
  versions rejected safely; recovery snapshots; no data deletion to recover;
  credentials excluded from backups explicitly (existing list in backup sheet +
  new sync tokens/backgrounds opt-in).
- **Least privilege:** no new Android permissions in M0 design without explicit
  review (camera for barcode scanning, photo picker/file access for background
  and existing exports, notifications/GPS/Health existing; server binds
  localhost by default).
- **Established cryptography only:** TLS, WebAuthn, Argon2id, SHA-256 hashing
  for tokens/checksums, established backup AES-256-GCM/PBKDF2 implementation
  already in repo; no invented cryptographic protocols. Server secrets generated
  with CSPRNG; tokens high entropy; pairing codes single-use/expiring.
- **User ownership:** export/delete local/server profiles; clear copy on what
  leaves device, what backups include/exclude, what server stores, and how to
  disconnect/erase.

## 3. Trust boundaries and data flows

```mermaid
flowchart LR
  subgraph Device[Phone / desktop browser]
    PWA[Static PWA + appState + IndexedDB]
    SEC[Platform secure storage / WebAuthn]
  end
  subgraph Home[Optional athlete-owned home server]
    WEB[Static PWA + /api/v1]
    DB[(SQLite WAL + blobs + backups)]
  end
  FOOD[Optional food lookup provider]
  MAP[Existing optional OSM tiles consent]
  PWA -- "optional HTTPS entity ops/blobs" <--> WEB
  WEB --- DB
  PWA -. "explicit consent query/barcode only" .-> FOOD
  PWA -. "existing tile consent" .-> MAP
```

Trust boundaries: device ↔ user-owned server (TLS + session token; server and
network path are user-controlled but hostile-network assumptions apply on LAN/
internet), server ↔ provider (server proxy with no personal data), browser/
WebView ↔ local storage (shared-device risk), native Android ↔ JS bridges
(trusted bundled origin only).

## 4. Threat model (assets, threats, mitigations, verification)

| # | Asset/threat | Scenario | Mitigations (design) | Verification / residual |
| --- | --- | --- | --- | --- |
| T1 | Server data disclosure | Exposed port / misconfigured reverse proxy / no auth | Bind loopback by default; fail-closed auth middleware on every profile/API route except `/health`/auth entry; HTTPS docs; no default profile/password; health check minimal; strong `OPENHYBRID_PUBLIC_URL`/RP ID validation; clear deployment warnings | Server authz test matrix; unauthenticated API tests all 401; external port scan/checklist; residual user misconfiguration documented |
| T2 | Credential theft/brute force | Password guessing, replay, token stuffing | Passkeys primary; Argon2id fallback with current parameters; rate limit/backoff/lockout; generic errors; high-entropy tokens hashed at rest; constant-time compare; short expiry/revocation; no default credentials; first-run setup token single-use/expires | Unit/integration tests for limits/lockout/token lifecycle; dependency audit |
| T3 | Passkey/WebAuthn phishing/MITM | Malicious origin/reverse proxy or user tricked | WebAuthn origin/RP ID/challenge/userVerification checks; HTTPS outside localhost; no credential in query; user confirms server URL/name on pairing; browser UI shows origin; no custom crypto | SimpleWebAuthn tests; manual browser/Android pairing test; residual phishing is platform/browser-mediated |
| T4 | Pairing code interception/replay | Shoulder-surf/capture code; reuse after expiry | Short TTL (~10 min), single-use, high-entropy code, hashed storage, attempt limit, bound to profile + initiator, action requires authenticated profile, code invalidated on success/failure threshold; QR contains URL+code via HTTPS, not long-lived secret | Pairing tests: expiry/reuse/wrong attempts/cross-profile; logs exclude code |
| T5 | Session/device theft | Stolen phone/browser session accesses server | Device/session revoke; token in Android Keystore/web secure storage; session timeout; lock-screen privacy existing; disconnect clears token; server lists devices; admin revoke all | Revocation tests immediate rejection; Android secure storage tests; residual stolen unlocked device with valid session until revoke/expiry |
| T6 | Cross-profile data exposure (IDOR) | One household profile guesses another's entity/profile/blob/export | Server-side profile scoping from session (never client-supplied profile ID trusted); every table/query/blob ref includes profile_id; blob ref check; list/conflict/backups scoped; admin separation; no public share endpoints | Automated IDOR tests for every endpoint type incl. blobs/conflicts/pull/push; security review |
| T7 | Malicious sync payload / injection | Oversized/deep JSON, prototype pollution, weird types, path traversal, unknown entity fields, XSS from imported titles/notes | Strict schema/type/bounds/depth/size limits; reject unknown entity types unless supported; sanitise/escape on render (existing); no dynamic code/HTML; server never evaluates client data; body limits/rate limits; field allowlists; validation failures per-op no corruption | Fuzz/edge tests; CodeQL/Semgrep; sync validation suite; XSS rendering tests |
| T8 | Blob abuse/poisoning | Path traversal/filename injection, zip/route bombs, large files, hash mismatch, cross-profile blob access | Content-addressed hashes only (server-generated paths, no user filenames); verify size/sha256/type limits; chunk limits; quota; profile reference check; client-side parsers already bounded (FIT limits, image decode caps); no SVG/HTML upload as sync blobs | Blob upload/download tests (corrupt/oversized/cross-profile/resume); resource limits |
| T9 | Active workout corruption/loss | Concurrent desktop plan edit or conflict overwrite; restore resurrection; duplicate session | Entity protocol active-session protections; snapshots immutable; explicit conflict UI; idempotent ops; tombstones/restore epoch; local first; no whole-state LWW; tests | Protocol test matrix appendix 19; Android notification/lifecycle tests |
| T10 | Restore/backup data exposure or loss | Backup copied off server/unencrypted; restore corrupt; password lost/weak | Server backup dir 0700/files 0600; docs recommend host disk encryption; optional encrypted portable export uses existing AES-256-GCM/PBKDF2 (password never stored); verify checksum/integrity + test restore; pre-restore backup; retention/rotation; sync credentials excluded; backups exclude secrets/device-local media unless opt-in | Backup/restore integration tests incl. corruption/tamper/retention; NOTICE/privacy docs; residual host compromise/filesystem access |
| T11 | Malicious/unsafe imported files or backups | Crafted backup JSON/CSV/FIT/plan/HTML/sanitised text; zip bombs; prototype pollution | Existing import validation/limits/scrubbing; extend validators for new roots; sanitise names/URLs; escape HTML; no dynamic eval; size/depth limits; recovery snapshot; fail closed | Existing+new import security tests; Semgrep/CodeQL |
| T12 | Third-party lookup privacy leak | Barcode/search reveals diet/health/product interest to OFF/provider; IP/device fingerprinting; background requests | Lookup off by default; explicit consent explaining data sent (query/barcode only, no diary/profile/device id); user-initiated; custom User-Agent with app/version; self-hosted proxy option preferred; cache; rate limit; disabling stops; CSP connect-src only approved if enabled; no images by default | Network-request tests (zero before consent; exact fields sent); CSP/static check; privacy copy inspection; residual provider IP/log policy disclosed |
| T13 | Food data poisoning/licence misuse | User relies on inaccurate community data; licence violation from bundled DB | Provenance/source/release labels; community warnings; user overrides/local custom foods; disclaimers; licence/attribution architecture (doc 09); legal review gate; no unlicensed source; no images by default | Source-specific attribution tests; legal review sign-off; data validation; residual community data error disclosed |
| T14 | Sensitive logging/telemetry/exfiltration | Server/app logs diary/health/location/tokens; crash telemetry; remote training | No analytics/crash SDK; server logs only request metadata minimal no body/tokens/query strings; redact auth headers; error messages generic to clients; no IP logging default; self-host logs stay on own server; backup/export user-triggered | Log scan tests; code review; privacy scan; no third-party network calls in tests |
| T15 | Shared-device privacy | Local browser profile reveals health/nutrition/photos; unsynced data left after logout; background photo visible | Existing local-first model documented; device lock/biometric OS; disconnect/local sign-out clears secrets not data (data protected by OS/browser profile); background photo settings privacy note; ability to remove photos; full data erase in Settings existing; screenshots/share not include private background by default | Copy/privacy docs; settings tests; residual shared unlocked device is OS/user responsibility |
| T16 | XSS/CSRF/clickjacking in browser/app | New UI renders untrusted food/recipe/server/device names as HTML; state-changing GET; iframe clickjacking | Escape all text (existing `escapeHtml`/DOM textContent), no inline event handlers, strict CSP `script-src 'self'`, no remote scripts; CSRF tokens/SameSite/Origin check for cookie auth; SameSite/HTTPOnly; frame-ancestors none; validate server-supplied names in UI | Existing CSP/XSS tests + new rendering tests; CSRF integration; CodeQL/Semgrep; residual same-origin XSS mitigated by CSP/escaping |
| T17 | Supply-chain/dependency compromise | New server/nutrition/barcode/auth dependencies vulnerable or malicious | Minimal dependencies; lockfile/pins; dependency-review/Semgrep/CodeQL; licence review; official established libraries; container minimal base/non-root; reproducible image; no runtime remote code/fonts; update process | CI security gates; npm audit/dependency review; SBOM/image scan at M3 release; owner dependency approval |
| T18 | Denial of service/resource exhaustion | Unauthenticated large uploads/search loops/sync storms/worker memory | Body/op/batch limits, rate limiting, auth required before heavy work, bounded SQLite queries, statement timeouts, container limits/healthcheck, backoff on clients, no recursive/expensive operations on client-provided graphs, search rate limit server-side | Load/abuse tests; container resource monitoring; residual home-server DoS by network attacker if exposed; docs |
| T19 | Backup/restore resurrection or rollback attack | Older backup re-enables deleted data or rolls back state without notice | Generation/epoch on restore + client reconciliation; tombstones retained; explicit overwrite confirmation; server logs/health alert old sequence; pre-restore backup | Restore matrix tests (appendix 19) |
| T20 | User mistakes/data loss | Accidental delete/reset/target edit/disconnect/disable | Confirmation/Undo patterns; explicit copy; draft transactions; no auto target changes; disconnect preserves data; disable preserves data; rollback/backup; fail-closed import | UX/browser checks for cancel/undo; acceptance tests |
| T21 | Motion/photo/appearance permission/privacy | Camera/mic/location overreach; EXIF/GPS in personal photo | Only request camera on scan action (never background); photo picked through platform picker; strip EXIF/GPS by re-encode before storage; no upload; no location permission new; launcher/icon no data | Permission tests; metadata inspection test; manual device check |
| T22 | Reverse proxy/TLS misconfiguration | User exposes plain HTTP/generic headers/CORS wildcard | Documentation + generated config examples; server rejects insecure config for passkeys; HSTS/secure cookies; no CORS wildcard/allowed origins from config; host header/origin validation; setup wizard test connection shows errors | Config integration tests with Caddy/nginx examples; security checklist; residual home network risk documented |
| T23 | Sync protocol logic bug | Merge algorithm overwrites/deletes legitimate data; duplicate replay | Pure protocol tests + property/fuzz-style invariants; idempotency receipts; server transaction tests; client retry tests; receipts; backups; no whole-state LWW | Protocol test matrix; chaos/interruption tests; code review; canary/self-host test profile only |
| T24 | Privacy/legal policy drift | Feature sends data without disclosure or changes licence/attribution | Owner approval gates; update `PRIVACY.md`, `SECURITY.md`, `NOTICE.md`, docs before shipping; consent copy test; privacy scan; no remote service without review | Privacy/legal review gate at M3/M4 release |

## 5. Authentication/session design detail (must be implemented with established libs)

- WebAuthn: register passkey for profile on HTTPS origin (RP ID derived from
  configured public URL, never arbitrary from request header unless trusted
  proxy validated); challenge stored server-side short TTL single-use; verify
  origin/RP ID/UV flags; avoid accepting `none`/unexpected algorithms; store
  credential id/public key/counter/sign count; cloned-attack warnings only as
  signal.
- Password fallback: Argon2id (memory ≥19 MiB, iterations ≥2, parallelism 1 as
  current OWASP minimum; tune/document), unique salt, constant-time verify,
  rehash on policy change; minimum length 12 (or owner policy), common-password
  blocklist optional local; generic login errors; rate limits per IP+account
  with backoff and temporary lockout; no password reset email required.
- Sessions: random 256-bit tokens; store SHA-256 hash; device binding name/id;
  expiry/rotation choices; revocation immediate; cookie flags `Secure;
  HttpOnly; SameSite=Lax/Strict; Path=/` (HTTPS); CSRF header/token for mutations
  if cookie auth; Android Authorization header from Keystore; no tokens in URL/
  logs/analytics; local logout clears browser token/cookie.
- First-run bootstrap: container logs a single-use random setup token + URL
  with expiry (30 min) or CLI `create-admin`; no default credentials; setup
  denied after first admin created unless explicitly reset via CLI with owner
  access; brute-force limit on setup token attempts.
- Household: admin creates profiles/users; users only access own profile;
  optional admin can export/delete profiles; no cross-profile sync/list; role
  checks server-side; session tokens bound to profile/user.
- Secrets storage server: env/config file permissions 0600; generated secret
  keys not baked into image; separate data volume; backup excludes plaintext
  credentials encrypted in DB only as hashes (no recoverable passwords).

## 6. Privacy UX requirements

- Before enabling self-hosted server: explain optional nature, what is stored
  on server, that data leaves device only to user's server, standalone remains,
  HTTPS/passkeys requirement, local data unaffected by disconnect.
- Before enabling online food lookup: clear consent copy naming provider(s),
  what is sent (query/barcode only, no diary/profile/device id), IP exposure,
  rate limiting/cache, how to disable; default off; server-proxy option when
  self-hosted.
- Background photo editor: local-only, EXIF/GPS removed, size caps, backup
  opt-in, never uploaded/synced.
- Settings privacy/About data summary and export/delete routes: server profile
  deletion, local data erase, backup exclusions, licences/attribution.
- No dark patterns: dismiss/disable as easy as enable; no nagging spinners/
  red dots for optional features; clear partial failure/offline states.

## 7. Pre-implementation security gates

Before M3 server/sync code merges:

1. Owner approves architecture/dependency list (D11) and data classification.
2. Threat model accepted by owner/security reviewer; any changes re-reviewed.
3. Dedicated authn/authz tests + coded review; dependency-review/Semgrep/CodeQL/
   privacy audit green on exact head.
4. No production owner infrastructure contacted; all testing on isolated
   localhost containers with synthetic profiles.
5. Backup/restore/restore-epoch/IDOR/rate-limit/CSRF/CSP tests passing and
   documented.
6. Privacy/security docs updated: `PRIVACY.md`, `SECURITY.md`, `NOTICE.md`,
   server self-hosting/security/backup docs, support/recovery guidance.
7. Physical Android device checks for token storage/biometric/lock-screen,
   pairing, background sync/battery, notification/return protection, offline.
8. Legal review for food data/attribution before M4 data ships.
