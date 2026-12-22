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

- **Health Connect (Android):** optional, read-only access to the fields you
  select — steps, sleep, resting heart rate and HRV — plus the history
  permission you can grant to read data older than 30 days. Permission is
  optional and reversible; denial never deletes training data. Health Connect
  readings are stored locally and, if you create a backup, are included in the
  backup file unless you choose a kind that excludes them; they are never sent
  to OpenHybrid.
- **Garmin Connect Personal API (optional Android integration):** each user
  creates and enters their own Garmin Connect Personal API key. The key and
  cached token are encrypted with Android Keystore on-device and never included
  in app state, backups, exports, diagnostics or logs. OpenHybrid calls Garmin
  directly from the device; no OpenHybrid server is involved. Use is subject to
  Garmin's own terms; OpenHybrid is not affiliated with, endorsed by or
  sponsored by Garmin.
- **Hosted web app:** the static app at openhybrid.app is served by Cloudflare;
  Cloudflare receives ordinary HTTP request metadata (such as IP address,
  requested asset, user agent and timestamp) as the hosting/CDN provider.
- **Maps:** route maps request tiles from OpenStreetMap only when you view a
  map; the provider receives ordinary request metadata such as IP address.
- **Optional support link:** Settings → About → Support OpenHybrid opens the
  project's Ko-fi page in your browser only when you choose it. OpenHybrid
  embeds no Ko-fi widget, script, pixel or payment processing; Ko-fi handles
  voluntary contributions under its own terms and privacy policy.
- **Backups and exports:** encrypted backups are created locally with a password
  you choose. A backup can include your local training records, locally saved
  health readings (including Health Connect and Garmin summaries), activity
  summaries, and for comprehensive backups GPS routes and sensor streams. They
  exclude credentials, tokens, encryption passwords and signing material.
  Optional WebDAV/Nextcloud uploads go only to a server you configure;
  credentials are sealed with Android Keystore. Android folder backups are
  explicitly labelled as unencrypted.

## Permissions

- Location: while a GPS run is active only.
- Notifications/alarms: optional workout/rest/reminder notifications.
- Health Connect: selected fields only.
- Network: local app assets and user-triggered map tiles/integrations.
- File access: only files you choose for import/export/backup.

## Contact and email

Public channels are listed in [SUPPORT.md](SUPPORT.md): contact@openhybrid.app
for general enquiries, support@openhybrid.app for user assistance and
security@openhybrid.app for private security reports (GitHub private
vulnerability reporting also remains available). When you choose to email us,
your email provider and ours process the message and address you send. The app
never automatically attaches training data, health information, backups, logs
or device identifiers to an email. Send only what is needed; avoid real health
or location data and use synthetic examples where possible. Replies are
best-effort with no response-time guarantee, and Ko-fi is governed by Ko-fi's
own terms and privacy policy. GitHub Issues and repository links open GitHub,
which processes data under GitHub's terms; public issues are visible to
everyone, so never post personal health data, credentials or precise location
there.

## Your choices

Export your data at any time (`Settings → Data & privacy`), delete individual
records or reset local data, revoke Health Connect permissions in Android, and
disconnect Garmin/remote backup in Settings. Uninstalling removes app-private
data; keep an exported backup if you may reinstall.

This document is a plain-language summary. Formal legal drafts are under
`docs/legal/` and must be reviewed before any app-store publication. For
sensitive security/privacy reports, use GitHub private vulnerability reporting
or security@openhybrid.app.
