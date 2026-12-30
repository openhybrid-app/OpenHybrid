# Verification and CI record

**Status:** local static verification and Android candidate verification PASS;
full Chromium inventory result and exact-head GitHub CI status are appended
below before final delivery. Nothing has been merged, deployed, tagged or
published.

## Local static verification

`npm run verify` — **PASS** on the final refined tree:

- privacy check / typecheck / version check (`0.42.1`, Android 1666)
- build-id check (`b08c427802d94`)
- precache check (`dashboard-remediation.css` included; final cache
  `openhybrid-v122-merge-h291c04edb239`)
- workflow/theme/register/completion guards
- **5,004 Node tests passed, 0 failed** (includes
  `tests/athlete_dashboard_0421_remediation.test.js` with 6M/range semantics,
  completed-week definitions and the all-areas chart detail label/value
  contract test)
- smoke import/render passed

The A2/A3 baseline inventory snapshot was regenerated
(`docs/design/athlete-dashboard-0.42/phase-a2/baseline.json`) for the changed
shipped-asset digest; the guards pass (`shippedAssetCount 611`).

## Permanent Chromium regression additions

- Script:
  `scripts/athlete-dashboard-0421-remediation-browser-check.mjs`
  — **7 groups PASS**:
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
- Earlier script updates remain: production dashboard check (History primary;
  completed-weeks selector; explicit Strength report opens canonical section;
  picker/area helpers), B.1 regression (3×3 picker, Escape/focus, chart-first
  evidence), B.1 workflows/navigation (History returns via dock; Bodyweight/
  Measures open canonical owners).
- Inventory remains **104** checks; baseline snapshots updated.

## Existing browser suite

- **Final-tree full local `npm run browser:verify -- --concurrency=4` (1,280.4s):**
  **All 104 required browser checks passed.** Four bounded timeout retries
  (`theme-visibility`, `copy-program`, `core-ergonomics`, and one loaded
  check in the run) all passed on retry; no timeout was ignored and no
  assertion was weakened. Log: `evidence/browser-verify-final.log`.
- **Earlier failure caught and corrected:** the first full local run on
  commit `baa3fc6a` passed 103/104; the existing B.1 regression guard failed
  only because our initial 200% picker fix auto-fitted to one column, breaking
  the required 3×3 category grid. The assertion was preserved unchanged; CSS
  was corrected in `a86ebddc` to keep 3 columns/3 rows with viewport-capped
  readable labels (measured 3 columns, 3 rows, 0 overflow, 16.185px labels at
  simulated 200% text) and the 200% picker gallery capture was regenerated.
  The B1 regression script passed standalone **7/7 groups**
  (`evidence/b1reg-refined2.log`) and the final-tree full rerun above confirms
  all 104 checks.
- **Final-tree targeted regression additions:** production dashboard check
  **8/8**, remediation check **7/7** (including the new nine-area readability
  and control-layout group), B.1 new-dashboard workflows **5/5**, B.1
  navigation **4/4**, all included in the 104-check full pass.

## Additional audits

- **Contrast audit:** `npm run contrast:audit` — **PASS** (1,515 text runs
  measured at 390px across light, midnight, slate, forest and ember; P0 0 ·
  P1 0 · P2 0; 0 measurable image backdrops skipped).
- **Performance baseline:** `npm run perf:baseline` — **PASS** (30/30 offline
  legacy hydrations; first paint online 96ms / offline 120ms against the 3000ms
  budget; DOM bounded 393 → 79 nodes; fully offline render; upgrade/cache
  checks pass).
- **Tap-map audit:** `npm run tap:map` — **PASS**: **65/65 origins reached ·
  443 probed · 129 declared · 0 defects**.

## Android candidate

See [`android-candidate.md`](android-candidate.md): final refined private
candidate build id `b08c427802d94`; debug unit **99/99**, lint **0 errors/88
warnings**, instrumentation **29 tests 0 failed/0 errors/3 skipped**;
signed release verification PASS (APK
`48add6db354a23df603f3aeb87114e1eabb74cb61927fe4aa1d8893cb1d8f8ac`, AAB
`efad81a12bc810f08acee1d3fe5ac02899e8d79699ca3d249dbed008cf719ead`);
signed in-place upgrade public 0.42.0/1665 → 0.42.1/1666 with preserved
`firstInstallTime`, certificate and identical on-device synthetic athlete
state mirror; Android WebView final check PASS with 26 CDP screenshots,
6/6 groups, zero external requests and zero JS exceptions.

## Exact-head GitHub CI

Candidate commit `a86ebddcca2cc359503a30409d9e524432c11915` — **ALL PASS**:

- **Required verification run `52720418184`:** Classify changes, Privacy audit,
  Web static verification, Android verification, Browser checks **1/3, 2/3,
  3/3** and the Required verification aggregate — all **pass**.
- **Security scanning run `52720418183`:** Analyze JavaScript, CodeQL and
  Semgrep security scan — all **pass**.
- **Dependency review run `52720418180`:** **pass**.

The final documentation commit following `a86ebddc` edits only evidence
markdown/verification records (no shipped asset, version or calculation
change); its exact-head required checks, security scanning and dependency
review are confirmed on PR #48 and in the delivery report. Nothing is merged,
deployed, tagged or published.
