# Phase B — physical Android & provider manual checklist (not yet executed)

These gates cannot be simulated in Node/Chromium and remain **open manual
owner gates** for the 0.42.0 candidate. Synthetic evidence alone does not close
them.

## Pixel 8 Pro / Android WebView (or another approved device)

- [ ] Install the signed candidate over the previous public/signed build with
      the same package identity (`app.openhybrid.android`) and verify
      `androidVersionCode` 1665 upgrades in place without data loss.
- [ ] Confirm schema v24 state, legacy `prGoals`, archived weeks, routes,
      streams, photos and Garmin/Health Connect settings survive first launch.
- [ ] Existing installation without dashboard preference: confirm Classic
      stays active and the one-time introduction appears; Try New, Keep Classic
      and Escape/Close each behave and persist; explicit preference skips intro;
      fresh install defaults to New with no intro; demo opens New.
- [ ] Switch Classic → New dashboard, background/kill/relaunch, confirm five
      navigation items, History overlay, Analytics and persistence of goals,
      indicators/cards and presentation.
- [ ] Verify Android Back/Forward: Settings, Personalise, Why/Readiness/day/
      chart dialogs, History day sheet, active workout resume, rest timer return,
      notification entry and scroll/focus restoration.
- [ ] Start/resume a strength session from Today, log sets, finish/cancel,
      confirm Today/History/Analytics recompute once with no duplicate session.
- [ ] Check safe-area insets, status/navigation bars, 320/360/412dp, 200% font
      scale, light/dark/AMOLED, reduced motion, 44px touch targets, no
      horizontal overflow, no content hidden behind fixed navigation.
- [ ] Verify offline install/relaunch/update via service worker/APK; zero
      unexpected network requests; map tiles only after explicit consent;
      GPS route/lap/split/map consent stays device-local.
- [ ] Verify backup export excludes device-local dashboard layout; explicit
      goals/layout text transfer works offline; malformed/future payloads fail
      closed; empty goal replacement requires explicit confirmation; layout
      claims are truthful; save failure rolls back; corrupt/malformed incoming
      goals/layout reject without partial writes.
- [ ] Verify strength Analytics on device: actual goal leads observed reps,
      exact/qualifying labels, e1RM separate, multiple goals/units, no
      e1RM substitution and chart labels readable at phone/tablet sizes.
- [ ] Verify Android app-private mirror round-trip includes additive fields.
- [ ] Confirm no signing identity, package id, permissions or targetSdk change.

## Live Garmin / Health Connect (manual, real accounts or approved synthetic provider data only)

- [ ] Connect/sync Garmin and Health Connect; verify readiness baseline signals
      (sleep/HRV/resting HR) appear on Today with correct freshness/confidence
      and missing signals stay missing.
- [ ] Confirm stale source shows stale/limited status and never a fabricated
      score.
- [ ] Verify circular symptoms (e.g. Garmin sleep/HRV + Health Connect sources)
      follow existing source-priority rules and show provenance.
- [ ] Confirm imported activities/F45/edit-in-place do not duplicate sessions
      and motorised distance never inflates running.
- [ ] Revoke permissions/disconnect: credentials/connection state stay
      device-local, no data leak, Today/Analytics degrade honestly.

## Store/legal/release

- [ ] Owner visual review of `phase-b/previews/` and, if supplied, R0
      reference archive comparison.
- [ ] Licences/notices unchanged and accurate; privacy review confirms synthetic
      evidence only; no credentials or real athlete data in repo/build.
- [ ] Explicit owner approval before merge to `main`, deployment, tag, GitHub
      release, Play Store submission or signing-related changes.
