# Studio 3.0 Phase B.1 — Evidence gallery and review index

Owner-friendly visual index. All images are generated locally from synthetic
prototype data and original/local assets; no network assets or real athlete data.
Generated **2026-12-25**. Baseline 0.39.0 and Phase B evidence under
`docs/design/studio-3.0/screenshots/` and `phase-b/` are **real production
baseline / preserved Phase B captures**, read only for comparison sheets and not
modified.

## Start here

| What to review | Open |
|---|---|
| Three-way Home comparison (0.39.0 → Phase B → B.1), 390 dark/light | [sheets/compare-home-390x844.jpg](sheets/compare-home-390x844.jpg) |
| Three-way Active comparison, 390 dark/light | [sheets/compare-active-390x844.jpg](sheets/compare-active-390x844.jpg) |
| Three-way Progress comparison, 390 dark/light | [sheets/compare-progress-390x844.jpg](sheets/compare-progress-390x844.jpg) |
| Three-way Plans comparison, 390 dark/light | [sheets/compare-plans-390x844.jpg](sheets/compare-plans-390x844.jpg) |
| Same four comparisons at 412×915 | [home](sheets/compare-home-412x915.jpg) · [active](sheets/compare-active-412x915.jpg) · [progress](sheets/compare-progress-412x915.jpg) · [plans](sheets/compare-plans-412x915.jpg) |
| All 27 prototype screens (5 core + 22 extended incl. 4 new) | [sheets/b1-27-screens.jpg](sheets/b1-27-screens.jpg) |
| 12 named accent colour gallery | [sheets/colour-gallery.jpg](sheets/colour-gallery.jpg) |
| Extreme custom colours × light/dark/AMOLED | [sheets/custom-extremes.jpg](sheets/custom-extremes.jpg) |
| 9 original app icons | [sheets/icon-gallery.jpg](sheets/icon-gallery.jpg) |
| Seasonal before/after + festive/light/no-override | [sheets/seasonal-gallery.jpg](sheets/seasonal-gallery.jpg) |
| Logger 320×568, simulated keyboard 390×500, scenarios | [sheets/logger-gallery.jpg](sheets/logger-gallery.jpg) |
| Home athlete states | [sheets/home-states.jpg](sheets/home-states.jpg) |
| Desktop/tablet | [sheets/desktop-tablet.jpg](sheets/desktop-tablet.jpg) |

## Individual high-resolution mobile evidence

- `screenshots/core/{dark,light}/{home,train,active,progress,plans}-{390x844,412x915}.png`
  — 20 PNGs at 2× device scale (390 and 412, dark and light) for the 5 core
  screens.
- `screenshots/extended/dark/<screen>-390x844.png` — 22 extended screens dark
  (includes the four new screens: `appearance`, `home-customise`, `icons`,
  `seasons`).
- `screenshots/extended/light/` — the four new personalisation screens in light.
- `screenshots/personalisation/` — AMOLED Appearance at 2× and Follow-system
  light state.
- `screenshots/colours/accents/` — 12 named accents on Home dark.
- `screenshots/colours/custom/` — 8 extreme custom colours (`#ffffff`, `#000000`,
  `#ffff00`, `#ff0000`, `#00ff00`, `#0000ff`, `#7f7f7f`, `#123456`) × light/dark/
  AMOLED Appearance screen.
- `screenshots/colours/surfaces/` — neutral and tinted surface examples.
- `screenshots/icons/` — 9 icon screens showing each selection, masks and
  monochrome preview.
- `screenshots/seasons/` — normal-before + Christmas/Halloween/New Year/Easter/
  Birthday dark + Christmas light/festive/no accent override.
- `screenshots/active/` — 320×568, keyboard 390×500, long12, drop, amrap,
  unilateral, timed, RPE.
- `screenshots/states/` — 10 additional Home athlete states + active-draft
  recovery state.
- `screenshots/desktop/` — desktop/tablet Home, Progress, Plans, editor,
  appearance, seasons, icons, AMOLED Home.

## Evidence and size

- Manifest: [evidence/manifest.json](evidence/manifest.json) (per-image metadata,
  rendered theme/accent/season/surface, screenshot/sheet counts, byte total).
- Curated total: **132 PNG screenshots + 16 JPEG contact sheets ≈ 16.47 MB**.
  This is intentionally smaller than the preserved Phase B directory (520 PNGs +
  44 sheets ≈ 62 MB) and is not intended to replace full Phase B coverage; it
  adds B.1-specific views and reuses Phase B/baseline files only by reference.
- No baseline or Phase B evidence file is copied or modified. The comparison
  sheets reference them directly via the local preview server during capture.

## Side-by-side comparisons

Each comparison sheet contains a 3-column × 2-row grid:

| Row | Column 1 | Column 2 | Column 3 |
|---|---|---|---|
| Dark | OpenHybrid 0.39.0 baseline | Phase B accepted B+ Teal | Phase B.1 current |
| Light | OpenHybrid 0.39.0 baseline | Phase B accepted B+ Teal | Phase B.1 current |

Viewports: 390×844 and 412×915. The comparison is for visual design review only;
production 0.39.0 remains unmodified.

## Review notes / known limits

- Baseline 0.39.0 includes dark-mode production screenshots for 360/390/412/
  768/1024/1440/1920 where captured; 320 and 430 high-res baseline evidence is in
  `phase-b/screenshots/baseline-hires/` and legacy baseline folders. Comparison
  sheets use available captures at 390/412.
- Contact sheet thumbnails are scaled; open individual PNGs for pixel-level
  inspection of type, focus states and contrast.
- Light-mode action buttons use derived saturated accessible colours with dark
  ink for teal/custom extremes; review if a darker action with white ink is
  preferred (see DELIVERY_REPORT critique).
- Simulated keyboard is a viewport/layout class (`is-keyboard-open` at 390×500),
  not a real Android IME or WebView resize. Real-device acceptance remains in
  [PHYSICAL_ACCEPTANCE.md](PHYSICAL_ACCEPTANCE.md).
