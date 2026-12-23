# openHybrid — Privacy Policy

**Last updated: 22 December 2026**

openHybrid is a local-first strength-and-running training app. This policy
explains what data the app handles and your choices over it. It is maintained by
the openHybrid project; the publisher/legal entity name and address must be
confirmed before any store publication. Privacy contact:
contact@openhybrid.app (security: security@openhybrid.app).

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
  and training views, plus the history permission you can grant to read data
  older than 30 days. Permission can be granted field by field and revoked.
  Readings stay in local app storage and are included in a backup when you
  create one; they are not sent to OpenHybrid.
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
- **Ko-fi (optional support link):** Settings → About → Support OpenHybrid
  opens the project's Ko-fi page in your browser only when you choose it. The
  app embeds no Ko-fi widget, script, pixel or payment processing; Ko-fi
  handles voluntary contributions under its own terms and privacy policy.
- **Hosted web app:** openhybrid.app is a static site served by Cloudflare,
  which receives ordinary HTTP request metadata (IP address, requested asset,
  user agent and timestamp) as the hosting/CDN provider.
- **GitHub:** documentation, issue and source-code links open GitHub only when
  selected; GitHub processes data under its own terms and privacy policy. Public
  issues are visible to everyone, so do not include health data, credentials or
  precise location there.

## Storage and sharing

Your data is stored locally (`localStorage`, IndexedDB and on Android an
app-private recovery mirror). OpenHybrid does not keep an OpenHybrid server copy
of your training or health data. Backups are created only when you choose;
encrypted backups use a password you set, and optional WebDAV/Nextcloud uploads
go to a server you configure. A backup can include locally saved health
readings, activity summaries and, for comprehensive backups, GPS routes and
sensor streams. Credentials, tokens and signing material are excluded from
backups and never sent to OpenHybrid.

## Contact and email

Public contact channels are listed in [SUPPORT.md](../../SUPPORT.md):
contact@openhybrid.app for general enquiries, support@openhybrid.app for user
assistance and security@openhybrid.app for private security reports (GitHub
private vulnerability reporting is also available). When you choose to email
one of these addresses, your email provider and ours process the message and
address you send. The app never automatically attaches training data, health
information, backups, logs or device identifiers to an email. Send only what is
needed; use synthetic examples and avoid real health or location data.
Best-effort replies carry no guaranteed response time; Ko-fi is governed by
Ko-fi's own terms and privacy policy.

## Your rights and choices

Export your data in Settings → Data & privacy, delete records or reset local
data, revoke Health Connect permissions in Android, disconnect integrations or
uninstall the app. Keep an export if you may reinstall. For privacy or security
questions, use GitHub private vulnerability reporting or email
security@openhybrid.app rather than posting personal data publicly. General
enquiries and user support use contact@openhybrid.app and
support@openhybrid.app; the app never attaches your data to an email.

## Children and changes

OpenHybrid is not directed to children under 16. We may update this policy as
the app evolves and will revise the date above.

This is a plain-language summary; platform listings require maintainer/legal
review before publication.
