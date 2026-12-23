# Phase 2 personalisation & everyday training — rendered evidence

All captures are real Chromium renders of the synthetic athlete only (never a
real athlete profile), with reduced motion enabled and the clock pinned to
Monday 30 November 2026. `before-*` files come from the 0.36.1 baseline
(`cfa3f8ad`); the unprefixed files are the 0.37.0 candidate. They were rendered
by `scripts/phase2-capture.mjs` and inspected before delivery. The 0.37.0 release is preserved on tag `v0.37.0`; the 0.37.1 hotfix keeps routine-session Standard-view header controls inside the card. The current public gallery is refreshed from production `/demo` in [`../readme/README.md`](../readme/README.md).

## Inspected changes

| Screen | Evidence | Notes |
| --- | --- | --- |
| Settings → Training → Modules | `before-modules-dark-390.png`, `modules-dark-390.png`, `modules-light-390.png`, `modules-dark-320-200.png` | Four optional preset cards (Strength, Hybrid, Running, Custom) lead the page; Strength shows “Current · Strength”, the distinct **Restore previous layout** action and copy that connected Health/Garmin stays exactly as configured. One column at 320px/200% with no clipping or overflow; Light and Studio dark use existing tokens. |
| Home — Strength preset | `before-home-strength-dark-390.png`, `home-strength-dark-390.png`, `home-strength-light-390.png`, `home-hybrid-*` | Strength removes endurance/hybrid balance surfaces and leads with weekly strength; Hybrid keeps the connected Home. No celebration overlay remains in the captures. |
| Progress — Strength preset | `progress-strength-dark-390.png`, `progress-strength-light-390.png` | Endurance, Balance and Fasting bands are absent; strength/recovery bands remain. |
| Active workout Standard | `before-workout-standard-dark-390.png`, `workout-standard-dark-390.png`, Light variants | Ordinary fast logging is unchanged; the handoff sheet keeps scrollable close controls. |
| Active workout Focus | `before-workout-focus-*` (baseline standard), `workout-focus-dark-390.png`, `workout-focus-light-390.png`, `workout-focus-light-320-200.png` | Only the current exercise card and exercise rail remain; the next set is highlighted, previous performance is shown above the rows, and the rest dock stays visible. 320px/200% Light fits without overflow and keeps 44px controls. |
| Active workout Compact | `workout-compact-dark-390.png`, `workout-compact-light-390.png` | Denser header/chrome/rows fit four working sets plus add-set controls and more exercise headers in view; secondary disclosures fold away while inputs, completion, previous column and rest dock stay visible. |
| Set options — equipment choices | `before-set-options-dark-390.png`, `set-options-dark-390.png`, `set-options-light-390.png` | Suggested weights come from the active plate profile (80 / 82.5 / 87.5 kg around the 82.5 kg ghost), with 44px chips; hidden for non-weighted kit. |

The 320/390/412px captures and layouts were checked geometrically by
`scripts/phase2-experience-browser-check.mjs` at 200% text for all three modes
(zero horizontal overflow, 44px targets, no clipped active content), plus
independent-side weight chips and backup restore checks.
