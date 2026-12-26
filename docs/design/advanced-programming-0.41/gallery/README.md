# Interactive prototype and visual gallery

**Design evidence only — synthetic data, not shipped production UI.**
Source: [`../prototypes/index.html`](../prototypes/index.html) (interactive; self-contained HTML/CSS/JS, no network, no remote fonts, no analytics, no production imports).
Gallery: [`index.html`](index.html) · machine-readable index: [`manifest.json`](manifest.json).

## How to view

- Open `prototypes/index.html` directly or via a local static server. The top bar switches all screens, Light/Studio/AMOLED, and 100%/200% text. Representative interactions are functional: change progression method, edit training max, add/remove drop chain, save toast, Use target (fills blank rows only, never ticks), explanation/override save/clear, weekly/deload preview apply/undo, stall reduce preview.
- Workout screens demonstrate coherent synthetic states: before starting, active/in-progress, completed top set + running rest timer, partially completed back-offs, completed workout, failed target, equipment constraint, recovery hold, manual override, and repeated exercise blocks. Volume, completed-set counts, rest timer, recommendations and previous values are all derived from the same fixture.
- Regenerate all captures and geometry audits with:

```bash
node docs/design/advanced-programming-0.41/tools/render-gallery.mjs
```

The renderer uses the repo's Playwright Chromium via `scripts/browser-runtime.mjs`, loads only local files (all network requests blocked), captures real Chromium screenshots with `fullPage: true`, and records rendered geometry. It does not touch production files or app storage.

## Coverage matrix (82 captures, 22 screens)

| Viewport | Screens | Themes | Text scales |
|---|---|---|---|
| **390 × 844** mobile | All 22 screens: program editor, simple target, set plan builder, progression rule, training maxes, weekly preview, progression history, 10 workout states, explanation, override, plateau review, deload preview, receipt | Light + Studio dark (all 22); plus 200% text Light + Studio dark for program, set-builder, workout, explanation | 100%, 200% |
| **412 × 844** Android | Key 7: program, set-builder, workout, workout-top-rest, explanation, override, receipt | Studio dark + AMOLED | 100% |
| **820 × 1180** tablet | Key 4: program, set-builder, workout, explanation | Light + Studio dark | 100% |
| **1440 × 900** desktop | Key 4: program, set-builder, workout, explanation | Light + Studio dark | 100% |
| **320 × 568** narrow audit (no screenshots) | All 22 screens | Light + Studio dark | 200% (44 geometry checks) |

Result of last render: **82/82 captures**, **0 horizontal-overflow or clipped-control failures**, **44/44 narrow 320px @ 200% geometry checks passed**. Full-page screenshots mean tall pages appear as long images; gallery cards show a consistent thumbnail crop.

## Screens/groups

| Group | Screens |
|---|---|
| Program builder | Program editor (Progression tab), Simple exercise target (beginner path), Set plan builder (top set + 3 percentage back-offs; optional drop chain), Progression rule selector + live example, Training max management, Weekly progression preview, Deload recommendation/preview |
| History & recommendations | Exercise progression history, Next-target explanation sheet, Manual override sheet, Stall/plateau review |
| Execution | Active workout (0 sets, no timer), before starting, top set completed + running rest timer (1/4 sets, 537.5 kg), partial back-offs (3/4 sets, 1,462.5 kg), completed (4/4 sets, 1,925 kg), failed target (410 kg, failure badge), equipment cap (2,160 kg, 30 kg cap), recovery hold (0 sets, held 100×5), manual override (105×5 vs suggestion 107.5×5), repeated Bench Press blocks (4/7 sets, distinct blockIds), post-workout receipt (4,020 kg, 10 sets) |

## What was inspected

Rendered PNGs were opened and inspected directly (not merely generated). The corrective pass inspected new Light/Dark/AMOLED captures including top-set + rest timer, partial back-offs, completed workout, failed target, equipment cap, recovery hold, override and repeated blocks. Existing visual fixes retained: responsive 320/200% wrapping, 44px controls, desktop tabbar hiding, sheet layout, no clipped selects or overflow. The fixture-consistency verifier (`tools/verify-prototype.mjs`) passes **27 checks** with 0 console/page errors and 0 external requests; it asserts volume, set counts, rest dock state, failed target marking, no fabricated equipment target, distinct repeated block IDs and all interactive flows.

## Known prototype-only simplifications (not shipped behaviour)

- Design prototype with simplified mock interactions and static coherent synthetic fixtures; it does not implement real logging/state/backup/migration.
- It mirrors Studio tokens/hierarchy instead of importing production styles; production surfaces must reuse shipped tokens/components and pass real browser/a11y/contrast/tap/offline gates.
- Representative states are shown; the UX spec covers all remaining states/copy. The prototype/gallery are excluded from the production allowlist, precache and app module graph.
