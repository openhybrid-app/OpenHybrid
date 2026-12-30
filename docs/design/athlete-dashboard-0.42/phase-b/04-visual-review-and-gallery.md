# Phase B — visual review, comparisons and gallery (B.1.1 updated)

## Render review

Real production renders were captured with Playwright from shipped
`index.html`/`js/app.js` using synthetic fixtures only
(`scripts/athlete-dashboard-042-production-capture.mjs`). Final B.1.1 capture:
**62 indexed entries (53 production screenshots + 9 comparison/contact
sheets) + 12 accent renders**, with [`previews/index.html`](previews/index.html) and
[`previews/manifest.json`](previews/manifest.json) (62 capture entries across
38 groups covering all 37 required evidence areas plus the R12 captures). Screenshots were opened and
inspected with image review, not just generated.

### Inspected and corrected in B.1

- **Branded contextual artwork:** hero uses a ported A.3.1 vector weight-plate /
  activity plate with brand mark and six activity topics; layout keeps copy
  readable, CTA in theme accent and artwork subordinate to decision data. Accent
  contact sheet (`sheets/accents-contact-sheet.png`) inspected: all 12 accents
  resolve legible CTA fill/ink without overflow.
- **Training Brief:** concise decision context with prescription, comparable
  previous performance, target/next session, return/reduced notes, readiness and
  load context; Why dialog carries reasons, provenance and limitations. Fixed
  duplicated/engineering-heavy visible prose.
- **Today first view:** phone hierarchy (compact hero < 260 px, brief, readiness
  Today vs 28-day columns, last-seven-days strip) fits above the fixed five-item
  nav at 390×844 and 412×915. Fixed strip clipping at 360/390 and light-theme
  contrast/CTA accent defects after visual inspection. Tablet 768/1024 and
  desktop 1440 layouts inspected; no horizontal overflow.
- **Analytics hierarchy:** compact toolbar, hero metric + unit-aware comparison,
  chart-first phone view all nine areas. Chart SVG viewBox is re-rendered from
  measured stage width so axis labels render at ~11–12 px on phones; x-label
  collision filtering avoids overlaps on long history; default selection picks
  the latest non-gap point. Fixed axis label overlap/clipping and nav overlap
  defects.
- **Strength metric integrity:** actual observed performance screenshot shows
  `105 kg × 5`, exact/qualifying labels, observed panel, separate estimated
  1RM context, volume/sets and goals; e1RM metric screenshot shows all elements
  switching together. Dark/light/AMOLED strength captures inspected.
- **Personalise & appearance:** full Personalise dialog, goals panel, portable
  transfer panel, and Settings → Appearance & Personalisation (with Classic/New
  dashboard switch, themes/accents) at desktop/phone. Appearance capture now
  scrolls to show the dashboard switch; fixed hidden/offscreen clipping.
- **Introduction:** existing-install one-time dialog at 390 and 1440 inspected:
  clear title/copy, Try New / Keep Classic actions, Escape/Close dismissal,
  safe-area and 44 px targets. Fresh installs skip it and land on New.
- **Comparison/contact sheets:** `today-a31-vs-production-390.png`,
  `strength-a31-vs-production-390.png`, `today-mobile-tablet-desktop-sheet.png`,
  `analytics-mobile-tablet-desktop-sheet.png`,
  `analytics-nine-areas-mobile-contact-sheet.png`,
  `accents-contact-sheet.png`, `themes-light-dark-amoled-sheet.png` plus the
  saved reference comparison sheets (R0 archive unavailable → reference column
  labelled directional preview-31, not parity).
- **Accessibility/responsive breadth:** the 53 production screenshots include 320/360/390/412
  phone, 768/1024 tablet, 1440 desktop, landscape 844×390, Light/Studio
  dark/AMOLED, 12 accents, 200% text, long names, large values, reduced motion,
  empty/active/rest/stale/reduced states, nine Analytics areas, comparison
  off/table/custom range, actual/e1RM goals, muscle map/contribution, goals,
  transfer, appearance, intro and History calendar/day detail.

## Gallery manifest coverage (37 required evidence areas)

The manifest tags each capture with requirements; coverage includes: Classic
Home vs New Today (1), context artwork/hierarchy (2), responsive composition
(3), Today experienced (4), Today new user (5), active resume
(6), rest/recovery (7), reduced-training (8), stale/missing data (9), Training
Brief/Why (10), readiness detail (11), History calendar/day (12), Analytics
Overview (13), Strength (14), actual rep progression (15), estimated 1RM
progression (16), muscle map front/back (17), muscle contribution drilldown
(18), Load (19), F45/conditioning (20), Running (21), Recovery (22), Body
composition (23), Motorsport (24), Consistency (25), comparison enabled (26),
comparison disabled (26), all-values tables (27), custom ranges (28),
personalisation (29), goal management (30), appearance settings (31), transfer
and restore (32), upgrade introduction (33), mobile/tablet/desktop layouts
(34/35), themes dark/light/AMOLED (36), large-text accessibility (37), plus
long programme names, large metric values and landscape phone.

## Reference status (R0)

`OpenHybrid-042-Reference.zip` remains unavailable locally and the live preview
URL returns HTTP 401. **Visual parity against that external reference is
unverified (blocked)**; no reference asset was fabricated or substituted. The
A.3.1 preview comparisons and this production gallery establish visual
direction and regression evidence only. The reference comparison sheets use
saved A.3.1 preview-31 screenshots as directional reference and label that
status explicitly.

## Accessibility/responsive evidence (browser checks)

- Production dashboard check: 320/360/390/412/768/1024/1440 no overflow, five
  visible primary items, interactive `.dsh` controls ≥44 px, all nine mobile
  Analytics plots fit above fixed nav, themes/200%/reduced motion.
- B.1 regression check R4: for each of 390/412/448/768/1440 × nine areas,
  rendered SVG label font ≥10.8 px, no overlapping/outside labels, markers
  inside SVG, no horizontal overflow, 44 px interactive targets, mobile chart
  above nav. Also 320–1440 Today, long names, large values, light/dark/black,
  all accents, 200% text reflow, reduced motion and 1040-day chart labels.
- B.1 next-dashboard workflows: next shell usable at phone/desktop with zero
  console/page errors and zero external requests across workout, History,
  Plans, Settings/backup/connections, Personalise.


## B.1.1 R12 targeted visual polish (inspected)

- **Analytics categories:** mobile and tablet use a 3×3 grid (desktop 9-column
  row at ≥900 px) with full wrapped names, `aria-label` full category + current
  marker, `aria-current="page"`, ≥44 px targets and focus outline. Chart stays
  first/visible above fixed nav at phone widths; no horizontal document
  overflow at 320/390/412/448/768/1024/1440.
- **Strength controls:** Exercise/Goal/Metric are one bordered, labelled group
  (`role="group" aria-label="Strength exercise, goal and metric controls"`);
  mobile 390 uses Exercise full-width + Goal/Metric paired (readable text,
  44 px), 320 uses compact 2-column pair, tablet/desktop 3 columns. R1 selected
  metric behavior unchanged (browser R1 + all-nine audit re-passed).
- **Weekly activity strip:** states are explicit (`Logged`, `Done`, `Planned`,
  `Missed`, `Active`, `Open`, `Rest`), icons reflect recorded/planned modality,
  durations are total minutes, multi-session days show a `2×` badge and total
  `30m · 2×`, plus a full accessible label/title and day sheet listing each
  session (e.g. `Recorded sessions (2 · 30 min total)`). Tap targets ≥44 px at
  320/390; focus-visible outline and reduced-motion transition preserved.
- **Inspection matrix:** 320/390/412/448/768/1024/1440, Light/Studio dark/AMOLED,
  200% text, long names, large values, empty/active/reduced/stale/rest,
  all nine Analytics areas and light/dark/black Strength were regenerated and
  visually inspected. New captures: `b1-analytics-strength-320.png`,
  `b1-weekly-strip-multisession-390.png`; sheets updated to 9 (62 total).
