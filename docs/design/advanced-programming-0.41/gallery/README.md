# Interactive prototype and visual gallery

**Design evidence only — synthetic data, not shipped production UI.**
Source: [`../prototypes/index.html`](../prototypes/index.html) (interactive; self-contained HTML/CSS/JS, no network, no remote fonts, no analytics, no production imports).
Gallery: [`index.html`](index.html) · machine-readable index: [`manifest.json`](manifest.json).

## How to view

- Open `prototypes/index.html` in a local browser (or `python3 -m http.server` from the repo root and browse to `/docs/design/advanced-programming-0.41/prototypes/`). The top bar switches screens, Light/Studio/AMOLED, and 100%/200% text. Controls are functional for representative interactions: open sheets, switch methods, add a drop chain, edit training max, apply/undo previews, Use target fills blank sets only, adjust override scope/save/clear, stall choice, apply/undo deload.
- Open `gallery/index.html` for the indexed gallery. Click any card to open the full screenshot.
- Regenerate all captures and the narrow layout audit with:

```bash
node docs/design/advanced-programming-0.41/tools/render-gallery.mjs
```

The renderer uses the repo's Playwright Chromium via `scripts/browser-runtime.mjs`, loads only local files (all network requests blocked), captures real Chromium screenshots with `fullPage: true`, and records rendered geometry. It does not touch production files or the app's storage.

## Coverage matrix (62 captures)

| Viewport | Screens | Themes | Text scales |
|---|---|---|---|
| **390 × 844** mobile | All 13 screens: program editor, simple target, set plan builder, progression rule, training maxes, weekly preview, progression history, active workout, explanation, override, plateau review, deload preview, receipt | Light + Studio dark (all 13); plus 200% text Light + Studio dark for program, set-builder, workout, explanation | 100%, 200% |
| **412 × 844** Android | Key 6: program, set-builder, workout, explanation, override, receipt | Studio dark + AMOLED | 100% |
| **820 × 1180** tablet | Key 4: program, set-builder, workout, explanation | Light + Studio dark | 100% |
| **1440 × 900** desktop | Key 4: program, set-builder, workout, explanation | Light + Studio dark | 100% |
| **320 × 568** narrow audit (no screenshots) | All 13 screens | Light + Studio dark | 200% (26 geometry checks) |

Result of last local render: **62/62 captures**, **0 horizontal-overflow or clipped-control failures**, **26/26 narrow 320px @ 200% geometry checks passed** (no horizontal document overflow; no essential control clipped outside its scroll container). FullPage screenshots mean tall pages appear as long images; gallery cards show a consistent thumbnail crop for browsing.

## Screens/groups

| Group | Screens |
|---|---|
| Program builder | Program editor (Progression tab), Simple exercise target (beginner path), Advanced set builder (top set + 3 percentage back-offs; optional drop chain), Progression rule selector + live example, Training max management, Weekly progression preview, Deload recommendation/preview |
| History & recommendations | Exercise progression history, Next-target explanation sheet, Manual override sheet, Stall/plateau review |
| Execution | Active workout (advanced + simple blocks, suggested target, rest dock), Post-workout progression summary (receipt) |

## What was inspected

The rendered PNGs were opened and inspected during Phase 1 (not only generated): 390 Light/Dark program editor, set builder, workout, explanation, weekly preview, progression history, receipt, deload, simple target, 200% explanation/workout, 412 AMOLED workout, 820 tablet workout. Issues found during inspection were fixed before the final render:

- `program` editor lacked wrap-friendly rows at 200%, and the pre-existing mobile tabbar leaked onto desktop; fixed with responsive wrapping, fixed 44px icon/tick targets, desktop tabbar hiding and `.sheet-layer` animated overlay sizing.
- Set builder load select clipped at 390; changed to a two-column field grid with shorter label.
- Large text (200%) chips/buttons clipped; fixed with wrapping/word-break, sheet footers stacking at large text, and set rows reflowing to two lines (previous under row, inputs sized to fit).
- Repeated "Override" chip/button confusion fixed to `Override` chip + `Edit rule`.
- Sheet backgrounds used full-height app shell creating blank space behind bottom sheets; fixed.
- `.chip` was nowrap and overflowed at 200%; fixed to wrap at word boundaries.
- 320px 200% receipt overflow fixed by single-column hero.

## Known prototype-only simplifications (not shipped behaviour)

- This is a design prototype with simplified mock interactions and static synthetic data; it does not implement real logging/state/backup.
- It does not use the production Studio stylesheet/classes directly; it mirrors the tokens/hierarchy to evaluate layout and flows in isolation. Implementation must reuse the shipped `css/tokens.css`, `css/studio3.css`, `css/brand-consistency.css`, shared components and real routing; final UI must pass the actual repository browser/a11y/contrast/tap gates.
- Only representative states are shown/captured (e.g., one held/stall/deload example, one override). The UX spec describes all remaining states and copy.
- The prototype and gallery are excluded from the production allowlist, precache and app module graph; no production file imports them.
