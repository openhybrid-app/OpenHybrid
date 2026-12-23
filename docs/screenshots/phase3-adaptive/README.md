# Phase 3 adaptive planning — before/after rendered gallery

Captured with `scripts/phase3-adaptive-capture.mjs` against deterministic
synthetic history (fictional athlete; no personal data).

- `before-*` — public 0.37.1 tree (`public/main` @ `4f40c871`) existing screens.
- `after-*` — Phase 3 candidate 0.38.0 (schema v23, additive storage only).

| Screen | Before | After |
| --- | --- | --- |
| Home 390 dark | `before-home-dark-390.png` | `after-home-dark-390.png` |
| Home 390 light | `before-home-light-390.png` | `after-home-light-390.png` |
| Home 320 dark | `before-home-dark-320.png` | `after-home-dark-320.png` |
| Home 412 dark | `before-home-dark-412.png` | `after-home-dark-412.png` |
| Home desktop 1280 dark | `before-home-dark-desktop.png` | `after-home-dark-desktop.png` |
| Home 390 200% text | `before-home-dark-390-200pct.png` | `after-home-dark-390-200pct.png` |
| Train landing 390 dark/light | `before-train-dark-390.png` / `before-train-light-390.png` | `after-train-dark-390.png` / `after-train-light-390.png` |
| Cockpit 390 dark | `before-cockpit-dark-390.png` | `after-cockpit-dark-390.png` |
| Cockpit 320 200% text | `before-cockpit-dark-320-200pct.png` | `after-cockpit-dark-320-200pct.png` |

New Phase 3 surfaces (after only):

- `after-schedule-dark-390.png`, `after-schedule-light-390.png`,
  `after-schedule-missed-dark-390.png`, `after-schedule-dark-320-200pct.png`
- `after-environment-dark-390.png`, `after-environment-light-390.png`
- `after-fit-time-dark-390.png`, `after-fit-time-light-390.png`
- `after-quick-builder-dark-390.png`, `after-quick-builder-light-390.png`
- `after-return-break-dark-390.png`
- `after-swap-substitution-dark-390.png`
- `after-finish-keep-changes-dark-390.png`

Visual review passes: (1) initial render review across dark/light, narrow,
desktop and 200% text found lower-contrast secondary button/tag/chip text in
light mode, over-capitalised substitution guidance text and a time-range display
bug in the fit-to-time comparison; all were fixed (token-based button
contrast/casing, natural-case guidance, finite after-range estimate) and
recaptured. (2) Final review confirmed Studio-token surfaces, readable light
mode, contained sheet scrolling, no horizontal overflow, 44px sheet controls
and sticky cockpit controls.
