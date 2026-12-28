# Phase A — visual comparison against the approved dashboard mockup

## Reference access and provenance

- **Primary reference:** the owner-supplied `OpenHybrid-Athlete-Dashboard.html` mockup (the same Today / Week / Progress design as `https://openhybrid-studio-42-mx.blackbatch2.chatgpt.site`).
- The live site returned **HTTP 401** and redirected the browser to ChatGPT sign-in; no session was available in this environment. The supplied HTML file was used instead and is preserved as [`../reference/owner-mockup.html`](../reference/owner-mockup.html). Only the synthetic first name, avatar initial and “Sample data” label were sanitised for public-repo evidence; layout, artwork, CSS and copy are otherwise unchanged.
- Reference captures are from the supplied HTML at 390/768/1440 (`previews/reference/`). Preview captures are from the isolated prototype using the deterministic synthetic athlete (`Avery`, today Mon 28 Dec 2026, last completed week 21–27 Dec 2026). **Synthetic data only; no real athlete records or imagery.**

## Side-by-side comparison sheets

| Sheet | What it compares | Link |
| --- | --- | --- |
| Today · 390px | Approved mockup phone view vs 0.42 preview phone view | [compare-today-390.png](../previews/compare-today-390.png) |
| Today · 1440px | Approved mockup desktop view vs 0.42 preview desktop view | [compare-today-1440.png](../previews/compare-today-1440.png) |
| Week · 1440px | Mockup training week (time bars, mix, session load) vs preview Week/History | [compare-week-1440.png](../previews/compare-week-1440.png) |
| Progress · 1440px | Mockup trend chart + strength goals/readiness + strip vs preview Progress | [compare-progress-1440.png](../previews/compare-progress-1440.png) |

![Today 390 side-by-side](../previews/compare-today-390.png)

![Today 1440 side-by-side](../previews/compare-today-1440.png)

![Week 1440 side-by-side](../previews/compare-week-1440.png)

![Progress 1440 side-by-side](../previews/compare-progress-1440.png)

## Visual parity achieved

| Visual dimension | Approved mockup | 0.42 preview | Assessment |
| --- | --- | --- | --- |
| Canvas / palette hierarchy | Dark charcoal `#0c1110`/`#0e1211`-range page, `#151d1b`-range panels, muted hairline borders, saturated mint accent, orange conditioning, blue running, purple motorsport, muted walking | Studio 3.0 semantic dark tokens (`#0e1211` bg, `#151c1a` panel, `#293a34` divider, `#3dd6b4` accent); same hierarchy and near-identical hues | **Match** (token-derived, accent-themeable; light mode lifts paper surfaces while artwork keeps contrast) |
| Typography | Large `system-ui` headings (~40px desktop/29px mobile), `-1.6px` tight tracking, 21px section titles, 14px body/small, tabular numerals, uppercase micro-eyebrows | Same scale/wghts/tracking using rem-based system font; tabular numerals throughout; same hierarchy and line lengths | **Match** |
| Layout / density | 1180px centered wide column, 1.45fr/1fr hero+readiness grid, 7-column strip, 3-up metric cards, 2-column Week, Progress chart + goals/readiness + strip | Same max-width, grids, gaps, panel padding (23px desktop/17px mobile), 21px panel radii, 52px+ rows | **Match** |
| Hero artwork | Layered mountain ridges, moon, stars, pine forest silhouettes generated deterministically; dark left scrim for white text | **Same ridge/tree geometry and composition** rendered with CSS custom-property colours; theme-aware sky/ridge palette + scrim; moon/stars retained | **Preserved** |
| Hero content | Pill “Today’s workout”, “Upper A”, “6 exercises · ~60 min”, one mint CTA “View workout →” | Exact same structure with live decision data from `buildTodayCardModel`/`buildHomeTodayDetails`; same CTA label; secondary button removed to match mockup | **Preserved** |
| Readiness panel | 60-tick circular ring (filled fraction), score, status, “Why N? ↗”, three rows with mini sparkline and value, short note | 60-tick SVG ring from real readiness score (82), status Ready, Why 82? link, Sleep/HRV/Resting HR rows with real values/sparklines, decision sentence + small provenance line | **Preserved** (+ honest confidence/provenance and missing dashes) |
| Last 7 days strip | 7 equal cards with day/date, coloured modality icon, title, minutes/Off, selected tinted card, “View week →” | 7 canonical day cards with same content; selected day tinted by modality; today’s weekday preselected; “View week →” opens Week/History | **Preserved** |
| Metric cards | 3-up panels: label ↗, large number + unit, sub-copy, sparkline area (mint/blue/orange); click navigates | Same 3-up cards: Rated load 1,455 pts (4 of 6 rated), Bench press 105 kg × 5 (Goal 130 kg e1RM), 5 km time 29:10 (best recorded effort), matching sparkline colours and click-to-Progress | **Preserved** (real labels/values; estimate note added) |
| Week screen | Training time bars with value labels + day labels; Training mix stacked bar + modality rows; Session load big total + rated count + icon/list/load/Unrated rows + chevron | Same panel structure/visual language with real canonical totals (1,455 pts / 5h 15m / 6 sessions; 115/45/35/30/90); rest row included; bars clickable; extended below fold with Unified History | **Preserved** |
| Progress screen | Metric switch, big value, change text, grid-line area chart with value ticks/date labels, Strength goals bars, Readiness panel, Last 7 days strip | Same structure with real range/bench/5K chart, equal-length comparison, strength goal bars with est. 1RM labels, same readiness panel/strip; range switch and Custom added; More panel below fold | **Preserved** (+ range control/expandable drilldowns) |
| Mobile responsive | Header brand/sample text, fixed 5-item bottom nav, stacked hero/readiness/stacked metrics with right-aligned sparkline, 7-col compact strip (day letter/icon), tabs full width | Header brand/synthetic/avatar, fixed 4-item production bottom nav, same stacked layout/hero/ring/strip/metric cards; tabs full width; 320/390/412 verified no overflow | **Preserved with intentional production nav difference** |
| Sheets | Single dialog style (dark raised panel, rounded 22px, backdrop dim) | Same dialog style, native modal, focus/Esc/backdrop, 44px close, scroll area | **Preserved** |

## Intentional differences and reasons

1. **Navigation count:** production rule is four bottom destinations (Home, Train, Progress, Plans); History is an exact-record overlay and Analytics is the Progress tab. The preview keeps that contract and uses the mockup’s header/bottom-nav visual treatment. The mockup’s 5-item `Home/Train/Plans/History/Analytics` is therefore shown as the four production tabs; the `A · Today / B · Week / C · Progress` switch remains the review control.
2. **Real data instead of demo constants:** score 82 (from actual Garmin-style signals), readiness sentence/provenance line, actual 5 km best (29:10 from recorded splits), real goals/targets, actual week dates (21–27 Dec 2026) and last-7-days definitions. The mockup’s interactive RPE slider that mutates a fake week is not reproduced; preview is read-only and links to the shipped editable flows.
3. **Honest provenance/missing states:** small “Estimated · 5 signals · high confidence” line, Unrated labels, `—` dashes, baseline/stale states, method notes and data tables. These add small copy but preserve panel rhythm and hierarchy.
4. **Expansion below the fold/sheets:** Today adds optional cards; Week adds Unified History; Progress adds range switch + More panel + drilldown sheets. First viewports remain close to the mockup’s density; complete existing functionality is discoverable without crowding the default glance.
5. **Accessibility differences:** visible mobile avatar (needed for Personalise at ≤390 where mockup hides it), 44px touch targets, semantic headings, focusable chart disclosures, labels on icon buttons, no colour-only status. Light mode and accents are required extensions the dark-only mockup did not demonstrate.
6. **Palette tokenisation:** mockup hex literals were mapped to Studio 3.0 semantic tokens (close but not byte-identical: e.g. accent `#46dfbc` → token `#3dd6b4`); this is required for existing accents, light mode and theme consistency.

## Complete visual evidence index

All images are regenerated by `node scripts/athlete-dashboard-042-capture.mjs` and listed in [`../previews/manifest.json`](../previews/manifest.json).

- **Responsive Today:** [320](../previews/today-320.png), [390](../previews/today-390.png), [412](../previews/today-412.png), [768](../previews/today-768.png), [1440](../previews/today-1440.png), [1440 full page](../previews/today-1440-full.png)
- **Responsive Week:** [320](../previews/week-320.png), [390](../previews/week-390.png), [412](../previews/week-412.png), [768](../previews/week-768.png), [1440](../previews/week-1440.png), [1440 full page](../previews/week-1440-full.png)
- **Responsive Progress:** [320](../previews/progress-320.png), [390](../previews/progress-390.png), [412](../previews/progress-412.png), [768](../previews/progress-768.png), [1440](../previews/progress-1440.png), [1440 full page](../previews/progress-1440-full.png)
- **Light mode:** [Today 390](../previews/light-today-390.png), [Today 1440](../previews/light-today-1440.png), [Week 1440](../previews/light-week-1440.png), [Progress 390](../previews/light-progress-390.png), [Progress 1440](../previews/light-progress-1440.png)
- **AMOLED black:** [Today 1440](../previews/black-today-1440.png)
- **States:** [Partial Today](../previews/partial-today-390.png), [Partial Progress](../previews/partial-progress-390.png), [Empty Today](../previews/empty-today-390.png), [Empty Week](../previews/empty-week-1440.png), [Empty Progress](../previews/empty-progress-390.png), [Stale signals Today](../previews/stale-today-390.png)
- **Existing accents:** [12-accent contact sheet](../previews/accents-390.png) (individual crops under `previews/accents/`), [custom accent sample](../previews/custom-accent-today-390.png)
- **Text scaling:** [Today 200% text](../previews/text200-today-390.png), [Progress 200% text](../previews/text200-progress-390.png)
- **Reference captures:** [Today 390](../previews/reference/today-390.png), [Today 768](../previews/reference/today-768.png), [Today 1440](../previews/reference/today-1440.png), [Week 390](../previews/reference/week-390.png), [Week 1440](../previews/reference/week-1440.png), [Progress 390](../previews/reference/progress-390.png), [Progress 1440](../previews/reference/progress-1440.png)

## Visual validation performed

All screens above were opened and inspected as rendered screenshots (not merely generated files). Checks performed in Chromium:

- no horizontal overflow at 320 / 390 / 412 / 768 / 1440 for Today, Week, Progress (`scrollWidth === clientWidth`);
- 200% root text at 390 for Today/Week/Progress: header wraps, titles/tabs wrap, no horizontal overflow;
- light, dark, AMOLED black and all 12 accents + custom render with readable contrast on mockup hierarchy;
- empty, partial and stale states render honest copy without errors;
- every drilldown sheet opens with correct title/content and no page errors (Today/Week/Progress/More/Lift/Customise/Custom range);
- preview makes zero external network requests and writes nothing to localStorage;
- reference side-by-side sheet images inspected against preview at 390/1440 for Today and 1440 for Week/Progress.

## Remaining review points

- The owner mockup site behind login could not be compared pixel-for-pixel beyond the supplied HTML; if the live site has additional states or responsive breakpoints, provide captures and we will reconcile.
- The approved mockup uses a 5-item nav visually; confirm the 4-tab production nav mapping above is accepted as the production contract.
- The preview intentionally shows real synthetic values/extra provenance copy and below-fold extensions; independent visual review should confirm these additions feel true to the mockup’s density.
