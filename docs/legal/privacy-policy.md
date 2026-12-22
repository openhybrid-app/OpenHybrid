# openHybrid — Privacy Policy

**Last updated: 22 December 2026**

openHybrid is a local-first strength-and-running training app. This policy
explains what data the app handles and your choices over it.

## Summary

- Your training data lives on your device. There is no OpenHybrid account
  system, backend or cloud sync.
- We do not sell data, show ads, or use advertising/behavioural analytics.
- Health and location data are sensitive; optional features require your
  explicit permission and can be revoked.
- You can export or delete your data at any time.

## Data you enter or generate

Training logs (workouts, sets, reps, weights, RIR/RPE, running distance/time,
notes), programme choices, body weight/measurements, wellness/fasting entries,
profile/settings and optional avatar images stay on your device.

## Optional health and location data

- **Health Connect (Android, optional):** read-only access to selected fields —
  steps, sleep duration, resting heart rate and HRV — to power in-app recovery
  and training views. Permission can be granted field by field and revoked.
- **Location (optional):** while a GPS run is active, the app records route,
  distance and pace in a foreground service with a visible notification; it
  stops when you finish. Saved routes stay with your local data.
- **Garmin Connect Personal API (optional Android integration):** each user
  configures their own Personal API key. The key and cached token are encrypted
  with Android Keystore on-device and are never included in app state, backups,
  exports, diagnostics or logs. Sync calls go directly from the device to
  Garmin; OpenHybrid has no server. Garmin's own terms govern the Garmin service.
  OpenHybrid is not affiliated with, endorsed by or sponsored by Garmin.
- **Maps:** map tiles are requested from OpenStreetMap only while you view a
  map; the tile provider may see ordinary request metadata such as IP address.

## Storage and sharing

Your data is stored locally (`localStorage`, IndexedDB and on Android an
app-private recovery mirror). Backups are created only when you choose; encrypted
backups use a password you set, and optional WebDAV/Nextcloud uploads go to a
server you configure. Credentials, tokens and signing material are excluded from
backups and never sent to OpenHybrid.

## Your rights and choices

Export your data in Settings → Data & privacy, delete records or reset local
data, revoke Health Connect permissions in Android, disconnect integrations or
uninstall the app. Keep an export if you may reinstall. For privacy or security
questions, use the repository's private reporting channel rather than posting
personal data publicly.

## Children and changes

OpenHybrid is not directed to children under 16. We may update this policy as
the app evolves and will revise the date above.

This is a plain-language summary; platform listings require maintainer/legal
review before publication.
