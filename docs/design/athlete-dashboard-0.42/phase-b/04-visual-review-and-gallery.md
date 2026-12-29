# Phase B — visual review, comparisons and gallery

## Render review

Real production renders were captured with Playwright from the shipped
`index.html`/`js/app.js` using synthetic fixtures only
(`scripts/athlete-dashboard-042-production-capture.mjs`). The screenshots in
[`previews/`](previews/) were opened and inspected:

- **Cross-platform first-view fit:** after Linux CI font-metric evidence, mobile padding/gaps and non-interactive line boxes were tightened slightly (information and 44 px controls unchanged) so first-view assertions pass on both macOS and Linux Chromium. Captures were regenerated after the change.
- **Mobile Today (390×844, Studio dark):** compact contextual barbell hero,
  compact Training Brief with Why link, Readiness ring + Today/28-day columns,
  seven-day strip with modality icons and compact Done/Rec states; all above
  the fixed five-item nav in the first view. Font sizes remain legible; no
  engineering terms in visible copy.
- **Mobile Today (412×915, Light):** Light tokens adapt surfaces/text; same
  hierarchy with no horizontal overflow.
- **Mobile Today (390×844, AMOLED black):** true-black surfaces keep contrast;
  no hardcoded palette introduced.
- **Desktop Today (1440×900, Studio dark):** five-item left rail; hero + Brief
  side by side, Readiness + seven-day strip, three indicator cards, Upcoming +
  Recovery/load context; no card nesting or clipped labels.
- **Mobile Analytics (390×844):** all nine areas exposed together; hero metric
  + comparison change; chart plot appears in the first view above fixed nav;
  previous-period dashed series; action buttons moved below the plot on phones;
  series chips scroll locally where a label is long.
- **Mobile Strength (390×844):** actual rep goal leads with `105 kg × 5`,
  remaining-to-target explanation and target; separate estimated-1RM chart and
  goal panel follow; observed rep target selector and accessible front/back
  muscle map exist below.
- **Desktop Load Analytics (1440×900, Light):** ATL/CTL overlays, TSB hero,
  range controls, previous-period series and readable axes.
- **Personalise sheet (1440×900):** navigation, style/artwork, indicators,
  Today cards, goals (with legacy read-only targets), portable transfer,
  appearance link, reset and reversible experience switch are all reachable.
- **Empty state (390×844):** honest no-data/no-plan content, no fabricated
  recommendation or physiology.
- **200% text (390×844):** Today and Analytics reflow without page horizontal
  overflow; charts/controls remain operable.

## A.3.1 before → Phase B after comparisons

The A.3.1 preview baseline (`../phase-a3/preview-31/`) was the approved visual
direction. The Phase B production screens keep the same restrained Studio 3.0
language while moving from read-only preview data to real production state,
dialogs, persistence and navigation. Key differences reviewed:

| Aspect | A.3.1 preview | Phase B production |
|---|---|---|
| Shell/nav | Preview shell with five items | Production Studio 3 shell; five items in next mode, classic four-tab fallback |
| Today data | Preview fixture | Production read model over `appState` with content-keyed cache |
| Personalisation | In-memory preview state | Persisted device-local prefs, goals, explicit layout transfer, reset/rollback |
| Analytics | Preview model/widgets | Nine production areas with real toolbars/tables/dialogs and deep-link compatibility |
| Strength goal hero | Preview example | Actual rep goal leads observed set; e1RM separate and never completes actual goal |
| Phone first view | Compact hero/Brief/readiness/strip; chart-first nine areas | Preserved: hero <260 px, Brief <280 px, strip above nav at 390×844; all nine chart plots above nav at 390×844 and 412×915 |

Open [`previews/index.html`](previews/index.html) for the paired gallery
(production captures alongside A.3.1 reference screenshots).

## Reference status (R0)

`OpenHybrid-042-Reference.zip` remains unavailable locally and the live
preview URL returns HTTP 401. **Visual parity against that external reference
is unverified (blocked)**; no reference asset was fabricated or substituted.
The A.3.1 comparisons and this production gallery establish visual direction
and regression evidence only.

## Accessibility/responsive evidence

- Browser check #2: widths 320/360/390/412/768/1024/1440, no overflow, five
  visible primary items, interactive `.dsh` buttons/summaries/nav ≥44 px high.
- Browser check #4: all nine areas at 390×844 and 412×915 have hero starts,
  chart plot inside first view (`plotBottom <= navTop + 2`) and plotted points
  inside plot bounds; no overflow.
- Browser check #6: active/empty/no-plan/unrated/planning/reduced/stale/missed/
  rest states render honestly; Escape closes day dialog; no errors.
- Browser check #7: Light/Studio dark/AMOLED surfaces differ with readable
  text; 200% text has no horizontal overflow on Today/Analytics/Strength;
  reduced-motion media disables transitions/animations.
