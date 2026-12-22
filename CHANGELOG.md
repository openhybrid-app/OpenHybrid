# Changelog

All notable changes to OpenHybrid are recorded here. Versions follow semantic
versioning; Android `versionCode` is explicit and monotonic in `package.json`.

## 0.33.2 — optional support, contact channels and documentation accuracy

- Added a single support configuration source in `js/support.js` for the
  owner-approved public channels: documentation, GitHub bug/feature reports,
  support@openhybrid.app, security@openhybrid.app, source code and the verified
  optional Ko-fi page `https://ko-fi.com/openhybrid`.
- Settings → About now groups App build info, **Help & support**, **Support
  OpenHybrid** and Diagnostics using existing Studio components. External rows
  carry an external indicator; email rows offer Email and Copy actions; Android
  opens mailto links in an email app and copies the address as a fallback when
  none is available. No widgets, scripts, tracking, payment processing, new
  permissions, stored state, prompts, reminders, tiers or personal identifiers
  were added.
- Added `.github/FUNDING.yml` for GitHub's native Ko-fi funding button, a local
  SVG README support link, [SUPPORT.md](SUPPORT.md), official contact channels
  in README/SECURITY/CONTRIBUTING/privacy documents and issue chooser, and
  matching organisation-profile support.
- Corrected the public written-guide count to 185 and removed a stale Supabase
  reference from the Android manifest comment. No schema, workout, persistence
  or network behaviour changed.
- Private Garmin-enabled 0.33.2/1649 acceptance candidate built locally for
  physical testing only; public Android distribution remains paused.

## 0.33.1 — security hardening

- Hardened trusted snapshot restore and settings path traversal against
  prototype-setting keys; added regression tests.
- Replaced dynamic console format strings with literal, argument-separated logs.
- Bounded Android vault envelope decoding and pinned GCM IV length; retained
  provider-generated random IVs and stored-per-envelope IVs.
- Added narrowly scoped, rule-specific Semgrep justifications for reviewed
  escaped-regex, launcher/permission-protected activity and GCM patterns.
- No schema, feature or product-direction changes. Production web deployment
  updated to 0.33.1 (build `b66b9efbf6ee6`); Android versionCode is 1648 and
  public Android distribution remains paused.

## 0.33.0 — migration baseline

### Workout Experience 3.0
- Focused active-workout cockpit with current/next set, previous results,
  suggested load, rest controls and fast set logging.
- Pause/resume across active timer, rest countdown and logging controls, with
  persisted paused state, active vs paused time accounting and native Android
  Pause/Resume notification actions.
- Canonical workout finish review and History detail; inline RIR/RPE including
  RIR 0, independent left/right sides, invalid-effort refusal and set editing.
- Native Android workout/rest notifications, rest alerts, system chronometers,
  Add 30/Skip/Return actions, privacy visibility and Android 16 Live Updates
  promotion with fallback.

### Settings 3.0
- Seven clear categories, local search with anchors/previews, clearer
  notification preferences, preserved stored preferences and retired-route
  redirects.

### Plans 3.0
- Weekly training calendar with move, skip, postpone, copy and Undo.
- Executable workout copies with independent snapshot targets, edit-copy and
  start/finish flow.
- Independent per-week day layouts with week-scoped editing, reset to template,
  duplicate layout and apply to later weeks.
- Configurable progression precedence: prescription > workout/day > programme >
  exercise > global > built-in Double, using the same explainable engine.
- Lightweight manual hybrid activity logging, History lifecycle, training-load
  and plan analytics, explicit imported-activity matching and schema v23.
- Complete plan analytics including copies, manual conditioning actuals,
  exercise frequency, estimated vs logged outcomes and block summaries.

### Data, integrations and privacy
- Additive schema v23 migration preserving existing data; validated import,
  merge, encrypted backup/restore and Undo.
- Native GPS run recording, FIT activity import/detail, Health Connect read-only
  support for selected fields, recovery intelligence and hybrid training load.
- Optional Garmin Connect Personal API bridge in Android builds, using each
  user's own key with Android Keystore encryption and no OpenHybrid backend.
- Fresh repository identity: `app.openhybrid.android`, privacy-neutral signing,
  explicit deterministic versionCode and sanitized public project metadata.
