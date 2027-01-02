# M0 review corrections and owner decisions — applied before M1

**Status:** M0 corrections completed on the reviewed M0 package and owner
decisions D1–D19 recorded. M1 production implementation proceeds on a
dedicated branch from this reviewed integration state. The frozen 0.42.1
candidate / PR #48 remains untouched.

**Reviewed baseline:** PR #49 branch `opencode/0.43.0-athlete-os`, reviewed
commit `287a4f633807c1488f1d04ecc20817f4ab228943`. Exact-head CI was checked
before correction work (PR #49 static/browser shards/Android/privacy checks
green as reported by GitHub).

## R1 — Navigation and feature preservation (applied)

**Finding:** The M0 proposal recommended a four-destination-only mobile
navigation, which would have removed History from the New five-item default.
Rejected by the owner.

**Correction:**

- **New default is five items: Home | Train | History | Analytics | Plans.**
  Preserved exactly in documentation, prototype dock, navigation concept A,
  History primary destination and acceptance criteria.
- **Optional four-item mode preserved:** Home | Train | Analytics | Plans with
  a persistent History header action (and existing reversible preference).
- **Classic behaviour preserved:** Home | Train | Progress | Plans with the
  existing History overlay path.
- **No sixth or seventh permanent mobile tab.** Nutrition and Coach integrate
  contextually through Home cards/quick actions, Analytics bands/insights,
  Settings and desktop sidebar.
- **History remains a genuine primary destination** in five-item mode with
  persistent navigation, correct Back, search, filters, calendar/list and exact
  record detail. The prototype now includes interactive `#/history`, calendar
  view, exact record detail with Back restoring search/filter state, and
  `?nav=four` optional mode.
- **Updated files:** `01`, `02`, `04`, `05` (rewritten), `06`, `07`, `08`, `09`,
  `16`, `17`, `18`, `20`, `README.md`, `prototypes/*`, capture/check scripts,
  gallery manifest/index and captures (`16-history-*`,
  `16-home-four-item-*`, updated dock on all mobile captures), and canonical
  `PRODUCT.md` / `ROADMAP.md` / `AGENTS.md` / `DESIGN_SYSTEM.md`.

**Evidence:** `16-navigation-*`, `16-history-mobile-dark-390.png`,
`16-history-calendar-mobile-dark-390.png`,
`16-history-exact-detail-mobile-dark-390.png`,
`16-home-four-item-mobile-dark-390.png`; interaction checks
`R1 Home/History/optional four-item` and layout sweep across all routes.

## R2 — Readiness and coaching data integrity (applied)

**Finding:** The prototype showed `HRV 61 ms` while stating today’s HRV was
missing; other synthetic fields also contradicted the diary/series.

**Correction / audit:**

- Readiness fixture now explicitly separates:
  - **Today:** sleep 7 h 42 m (last night), resting HR 52 bpm (today), HRV
    **not recorded today**;
  - **Latest:** HRV 61 ms, dated **3 Jan** (yesterday);
  - **28-day baseline:** sleep 7 h 32 m, resting HR 54 bpm, HRV 58 ms;
  - **7-day rolling:** HRV 59 ms (6 of 7 days), RHR 53 bpm, sleep 7 h 35 m;
  - **Missing today:** HRV;
  - **Confidence note:** Medium because today’s HRV is missing; the prototype
    score uses latest available HRV (dated) and never claims a today reading.
- All screens updated (Home, Home photo, desktop dashboard, weekly review
  missing-data lines, coaching missing fields) so missing/latest/baseline are
  never conflated and dates/provenance appear where relevant.
- Synthetic fixture audit also aligned: diary-derived values (1,104 kcal,
  89 g protein, 16 g fibre, 1,446 kcal remaining, 91 g protein remaining),
  weekly review suggestion missing-data values, nutrition-series counts
  (25 logged days, 24 weigh-ins), derived averages/target-met counts, weight
  start/latest/trend and analytics text; removed the contradictory “no sleep
  data last night” while sleep is recorded.
- **No new readiness calculation owner** was introduced; prototype display
  consumes the separated fixture observations only. Production M5 will
  continue consuming existing canonical owners.

**Evidence:** data fixture values and assertions in
`scripts/athlete-os-043-prototype-check.mjs` (`R2 Home/Desktop` interaction
checks); updated captures `01-home-*`, `03-desktop-dashboard-*`,
`10-coaching-*`, `11-weekly-review-*`; docs `10-coaching-calculation-contracts.md`,
`20-synthetic-fixtures-plan.md`.

## R3 — Personalisation storage ownership (resolved)

**Decision:** Use the **existing canonical Home layout owner
`settings.ui.home`** for layout configuration and the **existing Studio owner
`settings.studio3`** for appearance. No duplicate authoritative settings.

| Owner | Authoritative data | Not owned |
| --- | --- | --- |
| `settings.ui.home` (`js/ui/customize.js` / `settingsStore`) | Home card order, hidden cards, card display compact/expanded, card size/span preferences, quick-action order/visibility, named dashboard presets (`presets`), current greeting visibility/choice if layout presentation, layout reset/validation | Theme/accent/season/app icon/density/background images |
| `settings.studio3` (`js/theme/tokens.studio3.js` / `studio3` runtime) | Appearance mode, accent/custom hex, surface style, density, seasonal prefs, app icon + seasonal auto-icon, background metadata/prefs (blob in local media store), existing `home.readinessMode`/`metrics` display preferences | Card order/hidden/presets (captured into presets as saved snapshots but current authority stays canonical) |
| `settings.experiencePreset` / `experienceCustom` | Existing curated experience preset compatibility mirror; applying a preset writes canonical `settings.ui`/`settings.studio3` owners | No second layout store |
| `settings.textSize`, `settings.reducedMotion` | Existing accessibility owners | Not duplicated in studio3/ui |

**Presets:** named presets are stored under `settings.ui.home.presets` as
bounded snapshots of layout configuration plus referenced Studio display
preferences (`readinessMode`, metrics) and optional background preset id. They
are saved snapshots, not a second active authority: applying a preset writes
the canonical `settings.ui.home` values (and Studio home display values) in one
validated transaction. Validation drops unknown ids/duplicates, caps names/
counts; reset restores Studio defaults with Undo; backup/migration/merge/
restore include metadata through existing `settings.ui`/`settings.studio3`
validators (no schema bump required for additive preference fields). Future sync
treats both owners as device-local by default; explicit layout/settings sync, if
ever enabled, syncs the same canonical fields (presets marked with stable ids),
never a third store.

**Documented in:** `07-personalisation-and-appearance.md`,
`11-shared-data-model-and-schema-evolution.md`,
`18-risks-and-owner-decisions.md` (open ownership question closed).

## R4 — Visual verification blind spots (applied)

**Correction in `scripts/athlete-os-043-prototype-check.mjs`:**

- Removed the broad exclusion of descendants of `overflow:hidden/clip`
  containers. The detector now reports:
  - **viewport clipping** (visible element outside viewport);
  - **container clipping** (element outside any clipping ancestor's padding
    box, including partially hidden buttons/values/background controls);
  - **truncated content** (fixed/overflow-hidden text or ellipsis/nowrap
    labels whose scroll dimensions exceed client dimensions, including
    text-enlargement regressions);
  - **clipped SVG/text chart labels** (SVG `<text>` bounding box outside its
    viewBox after transforms, e.g. cut-off chart labels);
  - **small controls** below 44×44 CSS px;
  - **obscured controls** (fixed/sticky/fixture controls covered by a fixed
    dock overlay);
  - **dock clearance** (scrolled-to-bottom content must not remain hidden
    behind the fixed dock);
  - **keyboard/focus overlap** (focus a control, `scrollIntoView`, verify its
    centre is not covered by the fixed dock or outside the viewport).
- **Explicit scoped exceptions only:** `aria-hidden="true"` / decorative
  artwork, `.sr-only`, `data-verification-allow-clip` for intentional
  decorative clipped art, and `data-allow-x-scroll`/`data-allow-y-scroll` for
  legitimate local scrolling (e.g. wide data tables).
- **Regression fixtures added** under `verification/fixtures/`:
  - `detector-failures.html` — truncated label, partially hidden button,
    inaccessible value, cut-off chart SVG label, clipped background control,
    text-enlargement wrap regression, small control, off-screen value, fixed
    dock/focus overlap; every expected rule is asserted detected.
  - `detector-exceptions.html` — decorative artwork, explicit allow-clip,
    local horizontal table scroll and `.sr-only` stay clean (0 violations).
- **Prototype fixes triggered by the stronger detector:** dock 5/4 columns;
  History filter icon 44px; meal header wrapping at 200%; decorative
  mini-background photos marked `aria-hidden`; wide receipt table explicitly
  marked local scroll; readiness text wrapping; all 399 renders now pass with
  **0 failures / 93/93 checks**.

**Evidence:** `verification/layout-measurements.json` (`detectorRegression`),
`verification/interaction-checks.json`, fixture pages, and updated captures.

## Owner decisions D1–D19 recorded

All recorded in [18-risks-and-owner-decisions.md](18-risks-and-owner-decisions.md):

| ID | Decision recorded |
| --- | --- |
| D1 | **Modified Concept A:** preserve five-item default (Home/Train/History/Analytics/Plans), optional four-item mode and Classic; no sixth/seventh tab. |
| D2 | **Approve complete consolidated 0.43.0 scope** (all five workstreams, M6/M7). Reconcile `PRODUCT.md`, `ROADMAP.md`, `AGENTS.md`, `DESIGN_SYSTEM.md`, `docs/IMPROVEMENT_ROADMAP.md` with this authorised direction while preserving local-first/privacy/feature-preservation requirements. |
| D3 | Approve personal background images, local-first storage, metadata removal, image optimisation, bounded storage, explicit opt-in appearance backup. |
| D4 | Approve additional adaptive launcher icons and optional seasonal automatic switching (disabled by default). |
| D5/D20 | Approve food-source investigation and architecture; retain legal/licensing approval before bundling/distributing third-party datasets. |
| D6 | Approve optional barcode scanning with manual fallback; final dependency/permission review required. |
| D7 | Nutrition is opt-in; core diary functions offline without a server. |
| D8 | Online product lookup explicit opt-in only; never embed private API credentials. |
| D9 | Approve evidence-gated expenditure estimates; no automatic target modification. |
| D10 | Approve deterministic explainable coaching with explicit acceptance, dismissal and reversal. |
| D11 | Provisionally approve Node, SQLite and Docker Compose; select supported runtime and complete dependency/maintenance/privacy/security evaluation during M3. |
| D12 | Approve incremental entity-level sync with explicit conflicts, protected active workouts, idempotency, tombstones and recovery epochs. |
| D13 | Approve staged schema evolution in principle; each schema activation requires its own migration/verification gate. |
| D14 | Approve documented stacked-branch reconciliation strategy. |
| D15 | Approve configurable backup retention with integrity checking and independently verified restoration. |
| D16 | Provisional identity 0.43.0 / Android 1667. |
| D17 | Defer optional AI integration; coaching fully functional without AI. |
| D18 | Approve responsive multi-pane desktop layouts; evaluate resizable layouts from usability evidence. |
| D19 | Reconcile `DESIGN_SYSTEM.md` with existing Studio accent functionality; no palette rollback. |

## Updated verification summary (M0 corrections)

- `scripts/athlete-os-043-prototype-check.mjs`: **399 renders, 0 failures,
  0 external requests, 0 page errors; 93/93 checks passed** (including R1/R2/R4
  interaction + detector regression checks).
- `scripts/athlete-os-043-capture.mjs`: **89 prototype captures + 4 comparison
  sheets, 17.32 MiB**, all 16 concepts covered; captures opened/inspected.
- `npm run verify` and privacy/pre-push checks rerun on the corrected commit
  series before pushing to the integration branch.
