# Phase 4B rendered screenshot evidence

Captured by `node scripts/phase4b-coaching-capture.mjs` from the real app in a
real Chromium browser against the fictional
[`scripts/lib/synthetic-athlete.mjs`](../../../../scripts/lib/synthetic-athlete.mjs)
fixture only (no real athlete data). Today is pinned to Monday **30 November
2026** (synthetic clock). Light and Studio dark themes are both included.

The script records page-level horizontal overflow, interactive target geometry
and the rendered Today-card state/title/meta in [`manifest.json`](manifest.json).
All 22 captures report **0 page overflow** and **0 sub-44px target controls**;
none emitted page errors. The 320px/200% Home capture intentionally lets the
seven-day rail scroll locally inside its own track (the existing Phase 2/V7
contract) without page overflow; all other content reflows in one lane.

| File | Surface | Scenario | Theme | Viewport | Text scale | Page overflow | Small targets | Today state | Title |
|---|---|---|---|---|---|---:|---:|---|---|
| `home-deload-dark-390.png` | home | deload | dark | 390x900 | 100% | none | 0 | ready | Upper Strength |
| `home-deload-light-390.png` | home | deload | light | 390x900 | 100% | none | 0 | ready | Upper Strength |
| `home-deload-dark-320.png` | home | deload | dark | 320x760 | 100% | none | 0 | ready | Upper Strength |
| `home-deload-light-320.png` | home | deload | light | 320x760 | 100% | none | 0 | ready | Upper Strength |
| `home-deload-dark-412.png` | home | deload | dark | 412x900 | 100% | none | 0 | ready | Upper Strength |
| `home-deload-light-412.png` | home | deload | light | 412x900 | 100% | none | 0 | ready | Upper Strength |
| `home-deload-dark-desktop.png` | home | deload | dark | 1280x900 | 100% | none | 0 | ready | Upper Strength |
| `home-deload-dark-390-200pct.png` | home | deload | dark | 390x1200 | 200% | none | 0 | ready | Upper Strength |
| `home-deload-light-320-200pct.png` | home | deload | light | 320x1200 | 200% | none | 0 | ready | Upper Strength |
| `home-moved-dark-390.png` | home | moved | dark | 390x900 | 100% | none | 0 | rest | Rest day |
| `home-moved-light-390.png` | home | moved | light | 390x900 | 100% | none | 0 | rest | Rest day |
| `home-moved-dark-320.png` | home | moved | dark | 320x760 | 100% | none | 0 | rest | Rest day |
| `home-skipped-dark-390.png` | home | skipped | dark | 390x900 | 100% | none | 0 | rest | Rest day |
| `home-skipped-light-390.png` | home | skipped | light | 390x900 | 100% | none | 0 | rest | Rest day |
| `home-skipped-dark-320.png` | home | skipped | dark | 320x760 | 100% | none | 0 | rest | Rest day |
| `home-override-dark-390.png` | home | override | dark | 390x900 | 100% | none | 0 | ready | Custom Upper |
| `home-override-light-390.png` | home | override | light | 390x900 | 100% | none | 0 | ready | Custom Upper |
| `home-override-dark-320.png` | home | override | dark | 320x760 | 100% | none | 0 | ready | Custom Upper |
| `train-deload-dark-390.png` | train | deload | dark | 390x900 | 100% | none | 0 | ready | Upper Strength |
| `train-deload-light-390.png` | train | deload | light | 390x900 | 100% | none | 0 | ready | Upper Strength |
| `train-moved-dark-390.png` | train | moved | dark | 390x900 | 100% | none | 0 | rest | Rest day |
| `train-override-dark-390.png` | train | override | dark | 390x900 | 100% | none | 0 | ready | Custom Upper |

Manual inspection notes (images opened and reviewed):

- **Deload (dark/light, 320/390/412/1280, 200%):** Today shows the real
  planned strength session with "Deload week" in the week meta, the normal
  Start workout action, and Training intelligence "Follow your planned
  deload" — no push/PR text, no competing red/amber warning, no new card or
  palette. Train shows the same session and prescription (`2 × 5` sets/reps
  for the deload prescription).
- **Moved-away (dark/light/320):** Home and Train both render a calm **Rest
  day** with the move destination sentence (`Upper Strength moved to
  2026-12-04…`), next planned session and the recovery/wellness action; the
  moved session is not presented as today's workout. Week rail marks today as
  rescheduled locally.
- **Skipped (dark/light/320):** Home renders **Rest day** with "skipped for
  this week — not a missed session. Nothing was changed automatically."; the
  rail excludes it from planned-day count.
- **Retained changed-title override (dark/light/320):** Today/Train show
  **Custom Upper** with one exercise (4 working sets, ~20 min) rather than the
  repeating base template; no redesign, same Studio hierarchy.
- **320/200% light:** ordinary title/eyebrow wrapping flows in one column; the
  week rail is locally scrollable as designed; bottom navigation remains
  readable with no page-level horizontal scrollbar.
