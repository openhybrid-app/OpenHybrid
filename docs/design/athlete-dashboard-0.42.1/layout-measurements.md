# Layout measurements before and after

Raw evidence: [`layout-measurements.json`](layout-measurements.json)
(real Chromium, identical synthetic athlete, Studio dark, 390×844 phone and
1440×900 desktop; A = 0.41.2 `fb284d36`, B = released 0.42.0 `b9caeeae`, C =
original 0.42.1 remediation `8f9750c5`, D = final corrected 0.42.1 `7696af52`). The JSON
snapshot records the earlier remediation measurements; the final D refinements
below were re-measured and visually inspected in the A/B/C/D gallery. Additional widths 320/360/412/448/768/1024/1440
and the 12–16px gutter/edge-to-edge/chart-width assertions run in
`scripts/athlete-dashboard-0421-remediation-browser-check.mjs`.

| Measurement | A · 0.41.2 | B · released 0.42.0 | C · original PR #48 | Result |
| --- | ---: | ---: | ---: | --- |
| Phone 390 Home frame width | 390 | 390 | 390 | full-width |
| Phone Home header left/right gutter | 16 / 16 | **26 / 26** (16 + 10 cumulative) | **14 / 14** | 12–16px contract met |
| Phone Home hero x / width | 16 / 358 | 26 / 338 | **0 / 390** | edge-to-edge mobile artwork |
| Phone Analytics content x → right / width | 16 → 374 / 358 | 26 → 364 / 338 | **14 → 376 / 362** | full width, aligned with Home |
| Phone Analytics chart width | 336 | 314 | **350** | +36px vs 0.42.0; 93% of viewport |
| Phone range rail client / scroll width | 358 / 358 | **338 / 495** | **362 / 362** | horizontal chip scroll eliminated |
| Phone primary range controls | classic Progress only | 11 mixed chips | **7 primary + Completed weeks select** | coherent hierarchy |
| Phone History screen position | fixed overlay | fixed overlay | **static view** | real primary destination |
| Phone History nav inert / app inert | true / true | true / true | **false / false** | dock remains usable |
| Phone History history tab `aria-current` | none | none | **page** | correct active state |
| Desktop 1440 Home view/content | 1208 / header x 275.2→1396.8 | 1208 / x 303.2→1368.8 | **1208 / x 272→1400** | fills available space, aligned 40px gutter inside 232px rail |
| Desktop 1440 Analytics content x → right | 272 → 1400 | 300 → 1372 | **272 → 1400** | same gutter as Home |
| Desktop 1440 Analytics chart width | 762 | 1032 | **1116** | +84px vs 0.42.0, uses available width |
| Desktop 1440 History screen nav inert | true | true | **false** | side rail stays interactive; active History |
| Horizontal overflow at 320–1440 | 0 | 0 | **0** | no document overflow |

## 200% text and visual inspection

- Real `html { font-size: 200% }` test checks visible controls are within the
  viewport without clipping (excluding explicitly horizontally scrollable
  data-point/series rails). Hero action buttons wrap instead of being clipped.
- Category picker reflow measured on the final corrected tree (no viewport cap):
  normal 390px = 3 columns × 3 rows, 12.64px labels, 52px targets, 0 overflow;
  200% at 390px = 2 columns × 5 rows, **25.28px** labels (true 2×), ≥52px
  targets, 0 clipped labels, 0 overflow; 200% at 320px = 1 column × 9 rows,
  25.28px labels, 0 overflow. Picker heading enlarges 24px → 48px; keyboard
  Arrow/Home/End navigation and Escape focus return are covered in the R3
  browser group. Android WebView at 390/200% independently measured 2 columns,
  25.28px labels, 0 overflow/clipping/target defects.
- All mobile widths use 14px content gutters with safe-area max; full-bleed hero
  touches viewport edges without horizontal overflow.
- Images were opened and inspected for Today phone/desktop dark/light/AMOLED,
  Analytics phone/desktop dark/light/AMOLED, History phone/desktop, restored
  Weekly/Monthly/Year reports, Progress hub and 200% text; see
  [`gallery/index.html`](gallery/index.html). Remaining visual notes are in
  [`remaining-limitations.md`](remaining-limitations.md).

## Final refinement measurements (D)

| Measurement | Original PR #48 (C) | Final refined (D) |
| --- | ---: | ---: |
| Phone Home header gutter | 14px | **14px** |
| Phone Home hero | 390px full-bleed | **390px full-bleed** |
| Phone Analytics chart width | 350px | **350px** (plot height 116 → **178px**) |
| Phone Analytics range row | 2 rows, week control mid-row | **date line + weeks/arrows row; no horizontal scroll** |
| Phone 320 data-point strip | clipped `29 Nov` (scroll needed) | **all 5 points visible; wraps cleanly (no hidden scroll)** |
| Phone Recovery metric control | 178px half-row, 8.6px label | **276px full-row at 320px, 10.6px readable label** |
| Phone 200% picker | 3 columns with mid-word breaks | **single column, no mid-word breaks, no horizontal overflow** |
| Phone 200% controls | all controls wrap | **unchanged, all within viewport** |
| Desktop 1440 History list | full content width (1128px) | **1040px focused column** inside shell |
| Desktop 1440 Analytics chart | 1116px | **1116px** (unchanged full width) |
| Horizontal overflow 320–1440 | 0 | **0** |
| Android WebView overflow 320/390/412/768/1440 | — | **0** (emulated CSS width; 768/1440 captured at 1.25/0.75 DPR to fit the 1080px emulator surface) |

All D rows were inspected in the regenerated gallery; the Android WebView runs
also covered Light, Dark/AMOLED, 200% text and empty/partial states with zero
external requests or JS exceptions.
