# Phase B — physical Android & provider manual checklist (not yet executed)

These gates cannot be simulated in Node/Chromium and remain **open manual
owner gates** for the 0.42.0 candidate. Synthetic evidence alone does not close
them.

**Already verified in private emulator evidence (R13, not a substitute for the
physical-device items below):** debug unit 99/99, lint 0 errors/88 warnings,
debug/androidTest assembly, 29 instrumentation tests (0 failed; 3 seed gates
run separately via restart seed/verify 5/5 PASS), signed in-place upgrade from
public 0.41.1/1663 and private 0.41.2/1664 to 0.42.0/1665 (same package/cert,
firstInstallTime preserved), release APK/AAB verification with Garmin Personal
markers, and Android WebView dashboard/five-item nav/Analytics/History
Back/Resume/Back with zero external requests. Details:
[`14-android-candidate-and-upgrades.md`](14-android-candidate-and-upgrades.md).

## Pixel 8 Pro / Android WebView (or another approved device)

- [ ] Install the signed candidate over the previous public/signed build with
      the same package identity (`app.openhybrid.android`) and verify
      `androidVersionCode` 1665 upgrades in place without data loss.
      (Emulator upgrade from public 0.41.1/1663 and private 0.41.2/1664 passed;
      physical Pixel 8 Pro remains to be executed.)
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
- [ ] Verify Android app-private mirror round-trip includes additive fields and
      that a `strengthGoals:null`/malformed mirror fails closed without
      clearing local goals (R10 emulator/Node coverage exists; physical device
      confirmation remains open).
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

- [ ] Owner visual review of the **62-entry** `phase-b/previews/` gallery
      (53 screenshots + 9 sheets; includes R12 3×3 category grid, grouped
      Strength controls, multi-session weekly strip) and, if supplied, R0
      reference archive comparison (currently HTTP 401/missing).
- [ ] Licences/notices unchanged and accurate; privacy review confirms synthetic
      evidence only; no credentials or real athlete data in repo/build.
- [ ] Explicit owner approval before merge to `main`, deployment, tag, GitHub
      release, Play Store submission or signing-related changes. Private
      candidate artifacts remain outside Git and unpublished.
