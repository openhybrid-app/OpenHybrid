# Play Data Safety reference (draft)

This reference summarises data handling for a future store listing. It is a
draft for maintainer/legal review and does not imply a Play Store release exists.

- **Data collected by the developer:** none. No account, backend, analytics or
  crash reporter is operated by OpenHybrid.
- **Data stored on device:** training logs, profile/settings, body measurements,
  wellness entries, routes and optional photos; Android app-private recovery
  mirror.
- **Optional health data:** Health Connect reads selected fields only (steps,
  resting heart rate, HRV, sleep) with user permission, including optional
  history beyond 30 days; data stays local and may be included in a user-created
  backup. Health features and Health Connect require the Play Console Health
  apps declaration and a privacy policy disclosure; this file is not a Play
  Console submission or legal determination.
- **Optional location data:** GPS route recorded only during an active run on
  Android foreground service, or foreground browser geolocation on web.
- **Optional Garmin integration:** direct device-to-Garmin request using the
  user's own Personal API key stored in Android Keystore; no OpenHybrid server.
- **Optional Ko-fi support link:** opens ko-fi.com in the user's browser only
  when selected; no embedded widget, analytics, payment processing or data
  transfer by OpenHybrid. Ko-fi contributions do not unlock features; review
  Play Payments policy before any Play-distributed build carries the link.
- **Data sharing:** optional map tile requests to OpenStreetMap; optional
  user-configured WebDAV/Nextcloud backup; optional user-initiated Ko-fi link;
  no sale of data.
- **Deletion:** Settings → Reset All Data, record deletion, or uninstall.
- **Security:** local storage, encrypted optional backups, app-private Android
  storage, strict CSP/WebView boundaries.
- **Target age:** 16+ (health data; not directed at children).
