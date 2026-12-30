# Verification and CI record

**Status:** local static verification, full Chromium inventory, contrast /
performance / tap-map audits and private Android candidate verification PASS on
the final corrected code commit
`7696af528957a3cea6e460019bfecd073ca54eda`. Exact-head GitHub CI status is
recorded below and in the PR #48 delivery report. Nothing has been merged,
deployed, tagged or published.

## Local static verification

`npm run verify` — **PASS** on the final corrected tree:

- privacy check / typecheck / version check (`0.42.1`, Android `1666`)
- build-id check (`bdcf2eb2dcc64`)
- precache check (`dashboard-remediation.css` included; final cache
  `openhybrid-v122-merge-h6fe7d0de338e`)
- workflow / theme / register / completion guards
- **5,011 Node tests passed, 0 failed** (previous 5,004 plus 7 targeted R1–R3
  regressions: three in `tests/target_why.test.js` for prescription IDs and
  excluded-row labels, and four in
  `tests/athlete_dashboard_0421_remediation.test.js` for all-nine empty
  semantics, unknown duration, recorded zeros and separated body
  observations; the existing B1 load headline audit now expects explicit
  `No rated load history` rather than a bare dash)
- smoke import/render passed

The A2/A3 baseline inventory snapshot was regenerated
(`docs/design/athlete-dashboard-0.42/phase-a2/baseline.json`) for the changed
shipped-asset digest; the guards pass (`shippedAssetCount 611`).

## Final independent-review corrections R1–R3

- **R1 — prescription explanations (no internal IDs):**
  `js/workout/target-why.js` now validates a positive integer program week only.
  Genuine weeks keep `Program prescription for week N — sets × reps.`; one-off
  (`session:preview_active`), routine-started (`session:` copy), ad-hoc and
  resumed keys fall back to `Program prescription — sets × reps.` The active
  one-off fixture is exercised through `activeWorkoutWeekKey()` as well as
  direct key cases. `js/progression/recommendation-ui.js` renders excluded
  evidence rows with a valid ISO date or `Undated session`, never
  `sessionOccurrenceId`. Evidence: `tests/target_why.test.js` (12/12).
- **R2 — Analytics missing-data semantics:** all nine categories now
  distinguish recorded zero, no recorded sessions, unknown duration and missing
  observations across headline, first comparison, chart empty state/point
  readout, values table and period-detail dialog. Examples verified on the
  production model and in Chromium: `0 kg` external volume with logged
  bodyweight working sets (`Unchanged vs previous period (0 kg recorded in both
  periods)`), `0%` adherence with due planned sessions plotted as a recorded
  zero and detailed as `0 of N due planned sessions logged (0%)`, unknown
  duration as `Duration unknown …`/never `0 min`, empty categories as explicit
  `No … recorded`, and missing weigh-ins/readings kept as observations with
  separate entered measurements preserved. Canonical accounting formulas were
  untouched; `js/dashboard/period.js` only clarifies coverage wording so rated
  sessions missing duration are not mislabelled as unrated. Evidence:
  `tests/athlete_dashboard_0421_remediation.test.js` (8/8), the R2 browser
  group, refreshed `d/area-*`, `d/state-*`, `d/chart-*` captures and Android
  `analytics-390-state-noplan` capture.
- **R3 — category picker and 200% accessibility:** removed the
  `min(.79rem, 4.15vw)` viewport cap; normal 390px keeps the compact 3×3 grid
  (12.64px labels, 52px targets); true 200% text measures **25.28px** labels and
  reflows via `#dshAnalyticsRoot` container queries to 2 columns at 390px (5
  rows) and 1 column at 320px (9 rows), with 0 overflow, 0 clipped labels and
  ≥44px targets. Picker heading enlarges 24px → 48px. Keyboard Arrow / Home /
  End navigation moves within the category list, Enter activates, and Escape
  or selection returns focus to the picker; accessible names include the full
  category and current state. The same audit fixed a 320px/200% strength
  support-grid overflow by making the support grid rem-relative and wrapping
  its children. Evidence: `scripts/athlete-dashboard-0421-remediation-browser-check.mjs`
  R3 group at 390/320, updated B1 R12 200% reflow assertions, gallery
  `d/d-picker-open-390-200pct.webp`, and Android WebView `picker200` (2 columns,
  25.28px, 0 overflow/clipping/short targets) plus
  `gallery/d/android-webview-picker-open-390-200pct.webp`.

## Permanent Chromium regression additions

- Script:
  `scripts/athlete-dashboard-0421-remediation-browser-check.mjs`
  — **9 groups PASS** in the full run:
  1. full-width layout/gutters/hero/chart measurements at 320/360/390/412/448/
     768/1024/1440 and 200% viewport clipping
  2. unified range controls (7 primary + Completed weeks select; persistence;
     exact dates; historical dates carried to Progress hub; no duplicate
     visible range control; picker/category exact-date persistence)
  3. Phone History shows records early and keeps four-tab History modal
  4. primary History destination (persistent dock, active state, detail Back,
     re-tap top, browser Back/Forward, Android Back, Home scroll memory)
  5. Home restoration (quick actions, live fast, modules, classic customise,
     alternative workout chooser)
  6. Analytics depth restoration (full Progress hub/share, real Week/Month/Year
     reviews, canonical legacy contexts opened through the visible report links
     inside New with persistent nav/Back, Settings Bodyweight/Measures links)
  7. all nine Analytics categories readable at 320 and 1440: full-width
     recovery control, label fit, no hidden point-strip scroll, point buttons
     inside the strip, no horizontal overflow, 200% category tabs unclipped
  8. **R2 missing-data UI:** all nine empty categories, unknown duration hero /
     comparison / chart / selected point / detail dialog, recorded `0%`
     adherence with due sessions, and body tape measurement kept separate from
     missing weigh-ins
  9. **R3 picker accessibility:** normal compact 3×3 preserved; true 200% font
     scaling and 2-column (390) / 1-column (320) reflow; keyboard
     Arrow/Home/End/Enter/Escape focus handling; accessible names, one current
     category and 44px targets
- Script `scripts/athlete-dashboard-042-b1-regression-browser-check.mjs`
  — **7/7 groups PASS**. Its 200% category test now deliberately checks true
  text enlargement (`tabFont >= 24.9px`), 2-column accessible reflow, no
  clipped labels and 44px targets instead of preserving a capped 3×3 grid;
  normal 390/768/1440 layout assertions remain unchanged.
- Script `scripts/athlete-dashboard-042-production-browser-check.mjs`
  — **8/8 groups PASS**.

## Full Chromium inventory

- **Final corrected tree local `npm run browser:verify -- --concurrency=4`:**
  **PASS — all 104 required browser checks passed in 1,207.5s** (concurrency 4,
  **1 bounded timeout retry**: `copy-program-browser-check` hit its 180s bound
  and passed on retry in 200.9s; no timeout was ignored and no assertion was
  weakened). The full run confirmed production dashboard **8/8**, remediation
  **9/9**, B.1 regression **7/7**, B.1 workflows **5/5** and B.1 navigation
  **4/4** on the final code. Log: private candidate
  `candidate-0.42.1-1666-corrections/evidence/browser-verify-final.log`.

## Additional audits

- **Contrast audit:** `npm run contrast:audit` — **PASS**: 1,515 text runs
  measured at 390px across light, midnight, slate, forest and ember; P0 0 · P1
  0 · P2 0; 0 measurable image backdrops skipped; 0 known ratchet rows. Log:
  `evidence/contrast-final.log`.
- **Performance baseline:** `npm run perf:baseline` — **PASS**: asserted first
  paint online 96ms / offline 100ms against the 3,000ms budget, DOM bounded as
  history grows 393 → 79 nodes, 30/30 offline legacy hydrations, update/upgrade
  and offline-shell checks pass. Log: `evidence/perf-final.log`.
- **Tap-map audit:** `npm run tap:map` — **PASS**: 65/65 origins reached · 443
  probed · 129 declared · 0 defects. Log: `evidence/tap-map-final.log`.

## Android candidate

See [`android-candidate.md`](android-candidate.md): final corrected private
candidate directory `candidate-0.42.1-1666-corrections/`; build id
`bdcf2eb2dcc64`, precache `openhybrid-v122-merge-h6fe7d0de338e`; debug unit
**99/99**, lint **0 errors / 88 warnings**, instrumentation **29 tests, 0
failed, 0 errors, 3 skipped** (one immediate rerun after a transient
`AssetManager is open but the native object is gone` emulator crash on first
boot); signed release verification PASS — APK `5,153,309` bytes
`c625f32a8c47d431ce856c6e9e8cec0f77c3aa10afa52e79a66e1bfbb4a5b62f`, AAB
`6,157,037` bytes
`de6fefa1acc92a451a6525c20212e9adf81edead25f58f1ff16cae3dd8ee211d`;
signed in-place upgrade public 0.42.0/1665 → 0.42.1/1666 preserved
`firstInstallTime` (`2026-12-30 22:54:22`), certificate and byte-identical
on-device synthetic athlete state mirror (513,200 bytes; SHA-256
`41519f6b9f3bcc1c027579ce0e8ccc2b85d7e2280c7edf98d0b4165c63eee517`); Android
WebView final check PASS with **28 CDP screenshots, 6/6 groups**, including the
200% picker check (2 columns, 25.28px, 0 overflow/clipping/short targets), zero
external requests and zero JS exceptions.

## Exact-head GitHub CI

Final corrected code commit
`7696af528957a3cea6e460019bfecd073ca54eda` — **ALL PASS**:

- **Required verification run `52746203090`:** Classify changes, Privacy audit,
  Web static verification, Android verification, Browser checks **1/3, 2/3,
  3/3** and the Required verification aggregate — all **pass**.
- **Security scanning run `52746203013`:** Analyze JavaScript, CodeQL and
  Semgrep security scan — all **pass**.
- **Dependency review run `52746203055`:** **pass**.

The final documentation/evidence commit following `7696af52` edits only
`docs/design/athlete-dashboard-0.42.1/**` (markdown records, gallery index and
refreshed WebP evidence captures) and records no runtime/source, version,
schema or Android artifact change; its exact-head required checks, security
scanning and dependency review are confirmed on PR #48 and in the delivery
report. Nothing is merged, deployed, tagged or published.
