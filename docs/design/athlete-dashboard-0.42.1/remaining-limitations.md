# Remaining limitations and unresolved items

- **Independent review is required before merge/release.** Draft PR #48
  deliberately stops for Codex and owner review; nothing is merged, deployed,
  tagged or published.
- **Restored analytical detail visuals:** canonical legacy Progress/review
  screens now share Studio surfaces, segmented tabs, accent and typography, and
  no longer show blue cards/emoji empty states. They remain the original
  canonical screens with some legacy density and decorative PR trophy emoji
  (asserted by existing tests); a future redesign could re-author every legacy
  screen with the newer editorial components. This is a cohesion limitation,
  not a lost capability.
- **Data-point and multi-series rails:** chart point buttons wrap on narrow
  phones rather than hiding values; some multi-series selectors remain locally
  horizontally scrollable when their labels exceed the available width. Time
  range and completed-week controls never scroll horizontally.
- **Android WebView capture method:** real Android WebView screenshots are
  captured through WebView CDP because the headless emulator's `adb screencap`
  composited a duplicated tile of the WebView surface and the release WebView
  has remote debugging disabled by design. CDP shows the true rendered WebView
  surface and matches the Chromium captures. For 768/1440 CSS layouts, DPR is
  scaled to 1.25/0.75 so the capture stays within the emulator's 1080px
  hardware surface; layout viewport widths are still 768/1440 CSS px.
- **Physical Android hardware / WebView visual pass:** signed emulator
  candidate verification (unit, lint, instrumentation, signed 0.42.0→0.42.1
  upgrade with preserved synthetic athlete state, WebView interaction and
  screenshots) is recorded separately. The 0.42.1 notification/workout audit
  adds 37 real WebView functional checks and 15 inspected native screenshots
  (including real IME keyboard, force-stop cold start, offline launch,
  supersets, substitution, rest/notification actions, calculations and
  Light/Dark/AMOLED/200% states) with zero external requests and zero JS
  exceptions; see
  [`android-workout-audit.md`](android-workout-audit.md). Physical Pixel 8 Pro
  behaviour (real sensors, notifications/alarms, launcher transitions, real
  WebView rendering, TalkBack, background GPS, Health Connect, live Garmin
  Connect Personal API) and physical-device acceptance remain manual owner
  gates and are not claimed complete.
- **R0 external visual reference archive** remains unavailable/HTTP 401 in the
  project record; parity against that archive is unverified. A/B/C/D
  comparisons use actual 0.41.2, 0.42.0, original PR #48 and final corrected
  renders with deterministic synthetic data.
- **Classic Home hidden rendering:** the canonical classic Home DOM stays alive
  behind the New mount so modules/alerts keep one owner. Side-effecting writes
  are suppressed while New is active (daily score/streak persistence); Classic
  retains original behaviour. A future refactor could extract shared pure
  module components instead of keeping hidden DOM.
- **Privacy/legal/store gates:** privacy/terms review, Play Store submission,
  public AAB distribution and any 0.42.1 tag/release publication remain
  unperformed and require explicit owner approval.
