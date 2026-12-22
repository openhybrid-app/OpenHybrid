# openHybrid — maintainer handoff

*Baseline snapshot: OpenHybrid 0.33.0, fresh public repository identity.*

- **Public version:** `0.33.0`; **Android versionCode:** explicit
  `package.json` `androidVersionCode` = **1647** (migration baseline floor
  **1646**, never decrease). **Schema:** v23.
- **Runtime identity:** content-derived build id in `js/build-info.js` and
  generated service-worker cache revision in `sw.js` (regenerate after shipped
  changes; do not hand-edit).
- **Android identity:** `app.openhybrid.android` with its own project signing
  identity. Legacy private builds use a different applicationId and were not
  reused for public releases.
- **Stable surfaces:** 87 real-Chromium checks, 512 declared navigation intents,
  58 built-in programmes, 5,718 exercises (163 reviewed core + 5,555 imported,
  185 reviewed instruction sets), schema v23 migration/backup coverage.
- **Local gates:** `npm run verify` (static + Node tests + smoke),
  `npm run browser:verify` (87 checks), Android Gradle tests/lint/assemble and
  emulator instrumentation. Public GitHub release publication remains disabled
  until maintainers configure the new repository secrets, enable the publication
  variable and approve a release.
- **Cloudflare:** `wrangler.json` stages the production web root into `_site`;
  preserve the custom domain, manifest identity, service-worker scope and
  storage origins so installed PWAs update without reinstalling or losing data.
- **Data boundaries:** local-first; no account/backend; credentials are
  on-device only (Android Keystore); backups exclude secrets. Garmin support is
  an optional Android build-flag integration using each user's own key; it is
  not affiliated with or endorsed by Garmin.
- **Remaining human gates:** physical Pixel/Android device checklist
  (cutout/keyboard/notification actions/lock-screen/OEM, pause/force-stop
  persistence, Live Updates chip, live Garmin/Health Connect), legal review of
  platform policy drafts, Cloudflare production cutover and public release
  approval. See `ACCEPTANCE_CRITERIA.md` and
  `docs/design/connected-athlete/architecture.md`.
