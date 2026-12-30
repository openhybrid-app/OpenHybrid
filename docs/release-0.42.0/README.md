# OpenHybrid 0.42.0 — release record

**Status:** **released 30 December 2026** as **OpenHybrid 0.42.0 — Athlete
Dashboard** (version 0.42.0, Android versionCode 1665, schema v24 unchanged).
Public GitHub pre-release:
<https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.42.0>.

## Release identity

| Item | Value |
| --- | --- |
| Approved PR | #46 (consolidated main-target release PR) |
| Approved head | `e9284f43da01f4de58218fac1e9ee51c53fcedf4` |
| Base main | `fb284d360e95ec2315301e411365f2b3c72df1e6` (0.41.2 source baseline; public release line remained 0.41.1) |
| Protected squash merge | `b9caeeaedeca5c16a23a85d497e6d12d7f9b4d7a` |
| Release tree (parity with approved head tree) | `5a2294b52073014dd0f9c1a9ddb9bc51fc25211f` |
| Annotated tag | `v0.42.0` — tag object `523e919252e82b0d02dac5d37405eb58b4e2532f` on release commit `b9caeeae` |
| Web build ID | `b55954c7f0338` |
| Service-worker cache | `openhybrid-v122-merge-h52cfaeb4241d` |
| Cloudflare Worker | `openhybrid`, production version `0f73d73d-d425-4e69-8eae-1b2831f16662`, deployed from `openhybrid-app/OpenHybrid@b9caeeaedeca5c16a23a85d497e6d12d7f9b4d7a` (`repo-b9caeeae`) |
| Previous production Worker (rollback) | `54807a1b-26cf-46a2-b3c5-b063060bcab0` (0.41.1, `repo-6d028032`), preserved in deployment history |
| Published public APK | `OpenHybrid-0.42.0.apk` — **5,134,827 bytes**; SHA-256 `38ca64e493d11453e3c03ea116bee484a92967e4da93677638345ff8f684df4a` |
| Published checksums | `SHA256SUMS.txt` (APK checksum only) |
| Private AAB (not published) | `openhybrid-0.42.0-build1665.aab` — **6,138,454 bytes**; SHA-256 `b84dc74881e60e82b5f58e7a33521a9e60035ac3399f5adbb1bbb673a0fe47ac` |
| Signing certificate SHA-256 | `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7` (existing project identity, unchanged) |
| Package / targeting | `app.openhybrid.android`, versionName 0.42.0, versionCode 1665, minSdk 26, targetSdk 36, non-debuggable, Garmin Personal API bridge compiled in |

Direct public APK download:
<https://github.com/openhybrid-app/OpenHybrid/releases/download/v0.42.0/OpenHybrid-0.42.0.apk>.
Only the APK and `SHA256SUMS.txt` are attached to the release; the AAB stays
private. Previous releases (`v0.41.1`, `v0.41.0`, `v0.40.0`, `v0.39.0`,
`v0.38.0`, `v0.37.1`, `v0.37.0`, `v0.36.1`, `v0.36.0`, `v0.35.0`, `v0.34.0`)
and their APK assets remain preserved unchanged.

## Release disposition

- **PR #46** merged to `main` through the protected squash process after all
  exact-head required checks passed; PR #44 and PR #45 were closed as
  superseded, preserving their branches and review evidence.
- **Tag-triggered automation** remained fail-closed as designed
  (`Milestone Android release` run `52663553149` stopped at the disabled
  `OPENHYBRID_PUBLIC_RELEASE_ENABLED` guard). Publication used the established
  owner-authorised local pre-verified signed artifact path; no workflow
  guard/configuration, branch protection or signing identity was changed.
- **Final documentation closeout** is a separate documentation-only protected
  PR on top of the release commit; the `v0.42.0` tag stays on the production
  release commit `b9caeeae`.

## Delivered scope

### Athlete Dashboard (Today)

- Personalised Today decision with Training Brief, focused prescription and
  comparable previous performance, expandable Why sheet, contextual six-topic
  artwork, readiness with Today vs 28-day baseline/freshness/confidence, last
  seven completed days with explicit state/icon/duration/multi-session detail,
  configurable performance indicators/cards, upcoming training, recovery/load
  context and active-workout resume.
- Honest empty, partial, stale, reduced/returning, planning and unrated states;
  missing effort stays unknown rather than fabricated zero.

### Nine-area Analytics

- Overview, Strength, Load (ATL/CTL/TSB), F45 & Conditioning, Running, Recovery,
  Body, Motorsport and Consistency.
- 7D/30D/3M/1Y/All, 4/8/12/26/52 completed weeks and custom ranges;
  previous/next/latest; selectable series; interactive points/readouts;
  aligned dashed previous-period series; optional comparison; exact dates;
  accessible tables, method disclosure, drilldown and focus/Back restoration.
- Measured-width charts with readable rendered labels, collision filtering,
  gap-safe selection and clipped markers; tablet/mobile 3×3 category grid and
  desktop nine-column row.
- Interactive front/back muscle map with direct/indirect credits, contributing
  exercises and accessible table detail.

### Strength goals and training integrity

- Actual rep goals are evaluated from observed completed working sets in the
  comparable setup/convention bucket; estimated 1RM stays separate context and
  never satisfies an actual rep goal. Legacy numeric `prGoals` remains
  read-only estimated 1RM.
- Canonical working-set accounting: structured drops count as one working-set
  equivalent; warm-ups/partials/assistance/bodyweight stay separate.
  Released goldens preserved: 2,502.5 kg / 60 working reps / 5 structured
  equivalents (or 6 ordinary sets), 400 kg independent-side dumbbell example,
  640 kg structured drop example, 1,455 sRPE / 315 minutes / 6 sessions mixed
  week, F45 45 min at RPE 8 = 360 sRPE once, motorised distance excluded from
  human-powered running/cycling, FIT stride-rate cadence converted once
  (84 strides/min → 168 steps/min).
- Strict strength-goal validation (R16–R18): primitive types validated before
  conversion; booleans/arrays/objects/blanks/malformed numeric strings rejected
  with accurate reasons across replace, merge, portable transfer, archive/
  snapshot, Android mirror/bridge, split storage, rollback and boot; valid
  numeric strings and missing-optional semantics preserved. Malformed
  replacement leaves local state byte-identical; explicit empty replacement
  requires confirmation.

### Navigation, History, personalisation and Classic mode

- Five-item navigation (`Home · Train · History · Analytics · Plans`) with exact
  History overlay/calendar; four-item alternative retained; legacy Progress
  IDs, deep links, notifications and Back behaviour preserved.
- Personalisation: configurable indicators/cards, Today style, artwork,
  navigation, theme/accent, actual/estimated goals, explicit portable goals/
  layout transfer with opt-in layout restore, reset preserving training/goals.
- Fresh installs default to New with no introduction. Existing installations
  stay Classic and receive a clear dismissible once-only introduction; active
  workouts/recordings defer it; explicit preference wins; Classic is
  immediately reversible and lossless. `/demo` opens New directly.

### Conditioning, F45, multisport, maps and privacy

- F45/HIIT/conditioning quick start and in-place metadata editing; imported
  conditioning activities feed unified load once; motorised sport retains its
  physiology while staying separate from human-powered distance/pace.
- Recorded routes default to offline SVG outline with zero third-party
  requests; interactive maps use only the exact
  `https://tile.openstreetmap.org` endpoint after explicit device-local
  consent with attribution, overlays, laps, fullscreen/reset, chart sync,
  revocation, hidden mode and honest offline fallback. Map consent remains
  device-local and is excluded from backups/portable layout.
- Schema v24 unchanged; no backend, account, cloud, analytics beacon, remote
  font/media or new dependency; strict CSP and security headers preserved.

## Verification and production acceptance

- **Exact-head review CI** on approved head `e9284f43` (run `52631189733`):
  Required verification aggregate, Privacy audit, Web static verification,
  Android verification, Browser checks shards 1/2/3, CodeQL/Analyze
  JavaScript, Semgrep security scan and dependency review — **all pass**.
- **Clean release worktree verification:** `npm ci` + `npm run verify` passed
  on `b9caeeae` (privacy, typecheck, version 0.42.0/1665, build-id/precache,
  workflow/theme/register/Studio guards, **5,000 Node tests**, smoke).
- **Local real-Chromium inventory:** **103/103** checks passed; Android R16/R18
  candidate evidence: unit 99/99, lint 0 errors/88 warnings, instrumentation 29
  tests (0 failed, 3 manual seed/restart gates then 5/5 PASS), signed in-place
  upgrades public 0.41.1/1663 and private 0.41.2/1664 → 0.42.0/1665, debug
  upgrade, WebView dashboard/navigation/History Back/Resume/Back.
- **Live production acceptance (real Chromium against openhybrid.app):**
  - build `b55954c7f0338`, version 0.42.0, cache
    `openhybrid-v122-merge-h52cfaeb4241d`; exact CSP/security headers; `www`
    301 → apex; `/index.html` 307 → `/`; `/demo/` 301 → `/demo`; `/demo` 200;
    manifest/icons; all 611 required precached assets return 200 and match the
    clean release staged bytes; 6 optional assets return 200.
  - Dashboard production suite 8/8 groups: reversible Classic/New switch and
    five-item nav, Today golden content/phone first view/responsive 320–1440,
    personalisation persistence/transfer/reset/opt-in layout, nine Analytics
    areas/ranges/custom/drilldown/strength/muscle map, mobile chart-first for
    all nine areas, nine honest scenario states, Light/Dark/AMOLED + 200% +
    reduced motion, History/analytics deep-link integration.
  - Training integrity live checks: golden 2,502.5 kg / 60 reps / 5 equivalents,
    400 kg independent-side, 640 kg structured drop, 562.5 kg squat, 900 kg
    bench, muscle map; mixed week 1,455 sRPE / 315 min / 6 sessions; F45 360
    sRPE once; unrated walk effort unknown; motorised 38 km excluded from
    Running (72 km); cadence 84 spm and FIT 84→168 conversion; actual vs
    estimated goals (Bench 120×5 Not achieved with 122.5 kg e1RM; Squat 140×5
    Achieved from qualifying observed set); R16 malformed backup replace
    rejection and full-state preservation; backup merge with remote goal/week,
    local draft preservation and device-local map consent/dashboard preference
    isolation; active resume + notification-entry return without duplication.
  - Maps/privacy live checks: zero tile or third-party requests before consent,
    consent dialog/cancel, interactive mode requesting only exact standard
    OpenStreetMap tile URLs (synthetic tiles in test), attribution/copyright,
    dark/light presentation, overlays/laps/fullscreen/Escape/chart sync,
    revocation, hidden mode, imported interactive preference without local
    consent, blocked-provider offline fallback, no errors/overflow.
  - PWA: fresh install/service-worker activation/offline reload; live R7
    intro/Keep Classic/Try New/Escape/explicit Classic/active defer/fresh
    default New/demo 30/30 checks; same-origin 0.41.1→0.42.0 upgrade rehearsal
    from the exact released 0.41.1 tree preserving history/draft notes/active
    program/activation/custom programmes/prGoals/preferences/additive goals/
    schema and installing the 0.42.0 cache while introducing Classic safely.
- **Independent public download verification:** fresh download of
  `OpenHybrid-0.42.0.apk` and `SHA256SUMS.txt` from the GitHub release confirmed
  5,134,827 bytes, SHA-256
  `38ca64e493d11453e3c03ea116bee484a92967e4da93677638345ff8f684df4a`,
  checksum file agreement, Android package `app.openhybrid.android`, version
  0.42.0/1665, non-debuggable, targetSdk 36, Garmin Personal bridge markers and
  signing certificate
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7` via
  `scripts/verify-android-release.mjs --require-garmin-personal`.

## Production screenshot gallery

Genuine live production captures from the deployed 0.42.0 build with synthetic-only data are in
[`gallery/index.html`](gallery/index.html) (12 captures: Today mobile dark/
light and desktop, Analytics Overview/Strength desktop and mobile, Running and
Load, Personalise, History, existing-install introduction, and demo).

## Upgrade and rollback

- **Web/PWA:** existing installed PWAs update in place on
  `https://openhybrid.app`; refresh once if a cached version remains. Data stays
  in the same localStorage/IndexedDB origin and schema. Rollback:
  `npx wrangler rollback 54807a1b-26cf-46a2-b3c5-b063060bcab0 --name openhybrid`
  restores the preserved 0.41.1 Worker; device data is not cleared.
- **Android:** install the signed APK over public 0.41.1/1663 or earlier (same
  package/certificate). Android refuses lower versionCode in place; export a
  backup in Settings → Data & backup before upgrading or changing devices.
  Previous public APKs and tags remain preserved.
- **Feature rollback:** Classic/New dashboard switching is immediate and
  lossless; resetting dashboard layout/indicators preserves training, goals and
  legacy `prGoals`.

## Manual gates and limitations (not claimed complete)

- Physical Pixel 8 Pro acceptance (hardware sensors/permissions/alarms,
  launcher timing/shortcuts, background GPS/Health Connect/notifications) and
  live Garmin Connect Personal API / Health Connect validation will be
  performed by the owner after publication.
- R0 external design reference archive remains missing/HTTP 401; parity against
  that archive is unverified/blocked (A.3.1 preview comparisons are directional
  only and no reference was fabricated).
- No Play Store listing or public AAB download; privacy/terms review remains
  required before any store submission. OpenHybrid is a general fitness tool,
  not a medical device.
- Future roadmap directions (provisional, not implemented in 0.42.0): 0.42.1
  personalised visual experience; season planning and long-term athletic goals;
  connected health data centre; nutrition and body composition; optional
  self-hosting and cross-device synchronisation; explainable personalised
  coaching.

## Evidence index

- [`docs/release-notes/0.42.0.md`](../release-notes/0.42.0.md) — user-facing
  release notes and verification/installation record.
- [`docs/design/athlete-dashboard-0.42/phase-b/`](../design/athlete-dashboard-0.42/phase-b/README.md)
  — implementation, persistence, correction registers, 153-Critical capability
  register, visual gallery and verification evidence.
- [`docs/design/athlete-dashboard-0.42/phase-b/16-b12-strength-goal-validation-and-final-verification.md`](../design/athlete-dashboard-0.42/phase-b/16-b12-strength-goal-validation-and-final-verification.md)
  — B.1.2 R16–R18 strict validation, false-positive test audit and candidate
  evidence.
- [`docs/DEPLOYMENT.md`](../DEPLOYMENT.md), [`docs/versioning.md`](../versioning.md),
  [`docs/RELEASES.md`](../RELEASES.md) and [`HANDOFF.md`](../../HANDOFF.md) —
  production, versioning, distribution and maintainer handoff records.
