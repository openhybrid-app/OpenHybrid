# Privacy

OpenHybrid is local-first: your training and health data stays on your device
unless you explicitly export or back it up.

## What stays on your device

- Training history, workout sets and notes, programmes, routines, exercise
  settings, body measurements, wellness entries and preferences.
- GPS routes, sensor streams and progress photos (IndexedDB).
- On Android, an app-private atomic state mirror used for recovery.

No OpenHybrid account, backend, cloud sync, advertising SDK, crash reporter or
first-party analytics service exists.

## Optional features

- **Health Connect (Android):** read-only access to the fields you select —
  steps, sleep, resting heart rate and HRV. Permission is optional and
  reversible; denial never deletes training data.
- **Garmin Connect Personal API (optional Android integration):** each user
  creates and enters their own Garmin Connect Personal API key. The key and
  cached token are encrypted with Android Keystore on-device and never included
  in app state, backups, exports, diagnostics or logs. OpenHybrid calls Garmin
  directly from the device; no OpenHybrid server is involved. Use is subject to
  Garmin's own terms; OpenHybrid is not affiliated with, endorsed by or
  sponsored by Garmin.
- **Maps:** route maps request tiles from OpenStreetMap only when you view a
  map; the provider receives ordinary request metadata such as IP address.
- **Backups:** encrypted exports are created locally with a password you choose.
  Optional WebDAV/Nextcloud uploads go only to a server you configure;
  credentials are sealed with Android Keystore. Backups exclude credentials,
  tokens and signing material.

## Permissions

- Location: while a GPS run is active only.
- Notifications/alarms: optional workout/rest/reminder notifications.
- Health Connect: selected fields only.
- Network: local app assets and user-triggered map tiles/integrations.
- File access: only files you choose for import/export/backup.

## Your choices

Export your data at any time (`Settings → Data & privacy`), delete individual
records or reset local data, revoke Health Connect permissions in Android, and
disconnect Garmin/remote backup in Settings. Uninstalling removes app-private
data; keep an exported backup if you may reinstall.

This document is a plain-language summary. Formal legal drafts are under
`docs/legal/` and must be reviewed before any app-store publication. For
sensitive security/privacy reports, use GitHub private vulnerability reporting.
