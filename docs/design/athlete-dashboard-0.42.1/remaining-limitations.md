# Remaining limitations and unresolved items

- **Independent visual and functional review is required before merge/release.**
  This draft deliberately stops before merge, deployment, tag or publication.
- **Legacy report styling inside New:** restored Progress/review screens use the
  established Studio-era classic components; a few retain legacy emoji/heading
  styling (e.g. Week in Review streak module) and older density patterns. They
  are fully functional and token-driven but are not yet pixel-identical to the
  New editorial Analytics rhythm. This is a visual-cohesion limitation, not an
  inaccessible capability.
- **Horizontal data-point rails:** chart X-point buttons and some multi-series
  selectors remain horizontally scrollable when they exceed the viewport. This
  is intentional for data points (not filter/timeframe controls), with all
  values also available in the accessible table/readout. Range/filter controls
  no longer scroll.
- **Physical Android hardware / WebView visual pass:** signed emulator
  candidate verification is recorded separately; physical Pixel 8 Pro
  behaviour (sensors, notifications/alarms, launcher transitions, real WebView
  rendering, TalkBack) and live Garmin Connect Personal API/Health Connect
  validation remain manual owner gates and are not claimed complete.
- **Android WebView screenshot:** real Android WebView gallery capture requires
  a running emulator/device and is not included as a fabricated image.
- **R0 external visual reference archive** remains unavailable/HTTP 401 in the
  project record; parity against that archive is unverified. A/B/C comparisons
  use actual 0.41.2, 0.42.0 and corrected 0.42.1 renders with the same synthetic
  athlete.
- **Classic Home hidden rendering:** the canonical classic Home DOM is rendered
  behind the New mount so modules/alerts keep one owner. Side-effecting writes
  are suppressed in that hidden render path (daily score/streak persistence);
  classic mode retains them. Future refactoring could extract shared pure
  module components to avoid hidden DOM work entirely; current tests cover
  data-safety.
