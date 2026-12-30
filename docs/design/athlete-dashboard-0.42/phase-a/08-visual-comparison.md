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
| Readiness panel | 60-tick circular ring, score, status, “Why N? ↗”, three rows, `7h 48m` sleep, short note (~230px tall mobile) | 60-tick SVG ring from real readiness score, status, Why link, Sleep `7h 48m`/HRV/Resting HR rows, decision sentence + compact provenance; mobile panel compacted to ~223px at 390 (was ~284px), matching/exceeding reference density | **Preserved and compacted** (+ sleep h+m, confidence/provenance, missing dashes) |
| Last 7 completed days strip | 7 equal cards with day/date, coloured modality icon, title, minutes/Off, selected tinted card, “View week →” | 7 canonical day cards with date-derived weekday/date labels; selected day tinted by modality; “View week →” opens Week/History; explicitly labelled completed days | **Preserved with explicit calendar semantics** |
| Performance indicator cards | Configurable mockup-like metric panels with label, number, sub-copy, sparkline; click navigates | Auto-fit indicator cards from configured list: default synthetic fixture Rated load `1,455 pts known` (4 of 6 rated · 2 unrated coverage), Bench Press `105 kg × 5` (actual goal 120×5 not achieved; est. 1RM context), Running distance `6.0 km`; replaceable with any eligible lift/goal/running/conditioning/cycling/bodyweight/recovery/consistency/motorsport | **Preserved + configurable** (no fixed bench/5K; unknown/partial wording) |
| Week screen | Training time bars, Training mix, Session load total/list | Same structure with real canonical totals (1,455 pts known / 5h 15m / 6 sessions; 115/45/35/30/90), coverage sub-copy, unknown-load handling (`Unknown` for unrated weeks, never 0 pts), planned vs recorded rows kept separate, rest row included, clickable bars, extended Unified History | **Preserved + R2/R5 corrections** |
| Progress screen | Metric switch, big value, change text, chart, Strength goals, Readiness, Last 7 days strip | Same structure with dynamic configured chart switches (Rated load/Bench Press/Running by default; no fixed 5K), equal-length comparison + coverage, actual and estimated goal rows with type chips, same compact readiness/strip, range switch/Custom, More panel and nine expandable analytical modules with disclosures below fold | **Preserved + R2/R3/R4/R6 corrections** |
| Mobile responsive | Header brand/sample text, fixed 5-item bottom nav, stacked hero/readiness/metrics, compact strip, tabs full width | Header brand + History pill + 44px avatar (synthetic label hidden), fixed 4-item bottom nav, stacked hero/compact 223px readiness/strip/metrics, plain Today/Week/Progress tabs; 320/390/412 verified no overflow; 200% text including expanded modules passes | **Preserved with intentional production nav/copy differences** |
| Sheets | Single dialog style (dark raised panel, rounded 22px, backdrop dim) | Same dialog style, native modal, focus/Esc/backdrop, 44px close, scroll area | **Preserved** |

## Intentional differences and reasons

1. **Navigation count + History access:** production rule is four bottom destinations (Home, Train, Progress, Plans); History is an exact-record overlay and Analytics is the Progress tab. The preview keeps that contract and mockup visual treatment while adding a persistent **History** header action on every screen/breakpoint. Concept prefixes were removed from production-intended labels: tabs read `Today / Week / Progress`.
2. **Real data instead of demo constants:** real readiness score/sentence/provenance, actual top sets/e1RM/goals (including rep-specific goals that e1RM cannot satisfy), range-filtered best efforts in Running module, actual week dates (21–27 Dec 2026), explicit Rolling/Completed/Calendar semantics, and unknown/partial load coverage. The mockup’s interactive RPE slider that mutates a fake week is not reproduced; preview is read-only and links to the shipped editable flows.
3. **Honest provenance/missing states:** small “Estimated · 5 signals · high confidence” line, Unrated labels, `—` dashes, baseline/stale states, method notes and data tables. These add small copy but preserve panel rhythm and hierarchy.
4. **Expansion below the fold/sheets:** Today adds optional cards; Week adds Unified History and separate planned/recorded rows; Progress adds range switch + More panel + nine expandable analytical modules with full disclosures + drilldown sheets. First viewports remain close to the mockup’s density; complete functionality is discoverable without crowding the default glance. Accordion modules collapse to one-line summaries until expanded.
5. **Accessibility differences:** visible mobile avatar (needed for Personalise at ≤390 where mockup hides it), 44px touch targets, semantic headings, focusable chart disclosures, labels on icon buttons, no colour-only status. Light mode and accents are required extensions the dark-only mockup did not demonstrate.
6. **Palette tokenisation:** mockup hex literals were mapped to Studio 3.0 semantic tokens (close but not byte-identical: e.g. accent `#46dfbc` → token `#3dd6b4`); this is required for existing accents, light mode and theme consistency.

## Complete visual evidence index

All **64** images are regenerated by `node scripts/athlete-dashboard-042-capture.mjs`, listed in [`../previews/manifest.json`](../previews/manifest.json) and browsable in the indexed gallery [`../previews/index.html`](../previews/index.html) (grouped by comparisons, reference, states, Today, Week, Progress, themes/accents and 200% text).

- **Responsive Today:** [320](../previews/today-320.png), [390](../previews/today-390.png), [412](../previews/today-412.png), [768](../previews/today-768.png), [1440](../previews/today-1440.png), [1440 full page](../previews/today-1440-full.png)
- **Responsive Week:** [320](../previews/week-320.png), [390](../previews/week-390.png), [412](../previews/week-412.png), [768](../previews/week-768.png), [1440](../previews/week-1440.png), [1440 full page](../previews/week-1440-full.png)
- **Responsive Progress:** [320](../previews/progress-320.png), [390](../previews/progress-390.png), [412](../previews/progress-412.png), [768](../previews/progress-768.png), [1440](../previews/progress-1440.png), [1440 full page](../previews/progress-1440-full.png), [expanded analytical module 390](../previews/progress-module-open-390.png)
- **Light mode:** [Today 390](../previews/light-today-390.png), [Today 1440](../previews/light-today-1440.png), [Week 1440](../previews/light-week-1440.png), [Progress 390](../previews/light-progress-390.png), [Progress 1440](../previews/light-progress-1440.png)
- **AMOLED black:** [Today 1440](../previews/black-today-1440.png)
- **States:** [Partial Today](../previews/partial-today-390.png), [Partial Progress](../previews/partial-progress-390.png), [Empty Today](../previews/empty-today-390.png), [Empty Week](../previews/empty-week-1440.png), [Empty Progress](../previews/empty-progress-390.png), [Stale signals Today](../previews/stale-today-390.png), [Planning week 1440](../previews/planning-week-1440.png), [Planning day sheet 390](../previews/planning-day-sheet-390.png), [Unrated Today 390](../previews/unrated-today-390.png), [Unrated Today full page 1440](../previews/unrated-today-1440-full.png), [Unrated Week 1440](../previews/unrated-week-1440.png), [Unrated Progress 390](../previews/unrated-progress-390.png)
- **Existing accents:** [12-accent contact sheet](../previews/accents-390.png) (individual crops under `previews/accents/`), [custom accent sample](../previews/custom-accent-today-390.png)
- **Text scaling:** [Today 200% text](../previews/text200-today-390.png), [Progress 200% text](../previews/text200-progress-390.png)
- **Side-by-side comparisons:** [Today 390](../previews/compare-today-390.png), [Today 1440](../previews/compare-today-1440.png), [Week 1440](../previews/compare-week-1440.png), [Progress 1440](../previews/compare-progress-1440.png)
- **Reference captures:** [Today 390](../previews/reference/today-390.png), [Today 768](../previews/reference/today-768.png), [Today 1440](../previews/reference/today-1440.png), [Week 390](../previews/reference/week-390.png), [Week 1440](../previews/reference/week-1440.png), [Progress 390](../previews/reference/progress-390.png), [Progress 1440](../previews/reference/progress-1440.png)

## Phase A.1 visual review findings

- **Mobile readiness height:** reference panel measured ~230px at 390px; Phase A preview was ~284px; Phase A.1 compacts padding/ring/signal spacing/footnote to **~223px** at 390px (automated check asserts ≤240px), with sleep shown as `7h 48m` (and sleep consistency `7h 48m ± 18m`) everywhere.
- **History access:** persistent header History button appears on Today/Week/Progress at all widths (320–1440), with active state on Week; synthetic-data label is hidden on mobile so brand/History/44px avatar fit even at 320.
- **Labels:** concept prefixes removed from production-intended tabs (`Today`, `Week`, `Progress`); the mockup reference still shows `A · / B · / C ·` for comparison; this is an intentional R7 correction.
- **Metric cards:** default fixture shows Rated load with partially-known coverage, Bench Press lift (goal type/status visible) and Running distance; cards auto-fit and configurable replacement removes fixed bench/5K identity.
- **Goals:** actual and estimated goals are visually distinguished with type chips; bench 120×5 visibly reads `Not achieved` with observed 105×5 even though est. 1RM 122.5 kg exceeds 120; squat 140×5 reads `Achieved`.
- **Unknown load:** unrated Day/Week/Today/Progress states show `Unknown`/`Load unknown` plus coverage, and no `0 pts` wording; partial states use `pts known` plus coverage. Screenshots inspected: `unrated-today-390`, `unrated-today-1440-full`, `unrated-week-1440`, `unrated-progress-390`, `partial-*`.
- **Planning:** `planning-week-1440` shows the recorded Morning walk and planned Upper A separately in the same day; `planning-day-sheet-390` shows Recorded sessions and Planned sessions sections and `Unknown` load coverage for the unrated walk.
- **Modules:** `progress-module-open-390` shows the expanded Strength & rep-specific progression module with partial-period callout, metrics, previous-period comparison continuation and disclosure; `progress-1440-full` shows all nine collapsed module rows with partial badges/disclosures.
- **Responsive/theme/200%:** inspected `today-320`, `progress-320`, `light-today-390`, `progress-1440-full`, `compare-progress-1440` and regenerated light/black/accent/text200 captures; browser checks confirm zero horizontal overflow at 320/390/412/768/1440 and 200% text including all modules expanded.

## Visual validation performed

All screens above were opened and inspected as rendered screenshots (not merely generated files). Checks performed in Chromium:

- no horizontal overflow at 320 / 390 / 412 / 768 / 1440 for Today, Week, Progress (`scrollWidth === clientWidth`);
- 200% root text at 390 for Today/Week/Progress: header wraps, titles/tabs wrap, no horizontal overflow;
- light, dark, AMOLED black and all 12 accents + custom render with readable contrast on mockup hierarchy;
- empty, partial, stale, planning and unrated states render honest copy without errors;
- every drilldown sheet opens with correct title/content and no page errors (Today/Week/Progress/More/Lift/goal/Customise/Custom range); browser script adds R1–R7 visible assertions;
- preview makes zero external network requests and writes nothing to localStorage;
- reference side-by-side sheet images inspected against preview at 390/1440 for Today and 1440 for Week/Progress; regenerated after Phase A.1 corrections;
- Phase A.1 screenshots opened and inspected visually (desktop/mobile/light/320/planning/unrated/expanded module/comparison) — findings above.

## Remaining review points

- The owner mockup site behind login could not be compared pixel-for-pixel beyond the supplied HTML; if the live site has additional states or responsive breakpoints, provide captures and we will reconcile.
- Confirm the preview's compact mobile readiness (~223px), persistent History header action, plain Today/Week/Progress tab labels and below-fold analytical module density are accepted for production direction.
- Confirm the preview's configurable indicators and actual/estimated goals are approved before any additive persistence work in `11-remaining-limitations.md` §2.
- Intentional evidence differences remain: production nav has four bottom tabs (mockup shows five), preview uses real synthetic data instead of demo constants, and the review switch is not part of production navigation.
