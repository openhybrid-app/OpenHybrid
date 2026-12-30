# Verification and CI record

**Status:** local static verification and Android candidate verification PASS;
full Chromium inventory result and exact-head GitHub CI status are appended
below before final delivery. Nothing has been merged, deployed, tagged or
published.

## Local static verification

`npm run verify` — **PASS** on the final refined tree:

- privacy check / typecheck / version check (`0.42.1`, Android 1666)
- build-id check (`bf7cecc8fd921`)
- precache check (`dashboard-remediation.css` included; final cache
  `openhybrid-v122-merge-hcd141ba0fdcf`)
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

Full local `npm run browser:verify -- --concurrency=4` result and the final-tree
targeted checks are recorded here after completion (see appended section
below). The exact-head CI run executes the full inventory on the pushed tree.

## Additional audits

- **Contrast audit:** `npm run contrast:audit` — **PASS** (1,515 text runs
  measured at 390px across light, midnight, slate, forest and ember; P0 0 ·
  P1 0 · P2 0; 0 measurable image backdrops skipped).
- **Performance baseline:** `npm run perf:baseline` — **PASS** (30/30 offline
  legacy hydrations; first paint online 116ms / offline 108ms against 3000ms
  budget; DOM bounded 393 → 79 nodes; fully offline render; upgrade/cache
  checks pass).
- **Tap-map audit:** `npm run tap:map` — **PASS**: **65/65 origins reached ·
  443 probed · 129 declared · 0 defects**.

## Android candidate

See [`android-candidate.md`](android-candidate.md): final refined private
candidate build id `bf7cecc8fd921`; debug unit **99/99**, lint **0 errors/88
warnings**, instrumentation **29 tests 0 failed/0 errors/3 skipped**;
signed release verification PASS (APK
`fdec2901465968785efff521857a2137dffda45ec37057e8f639b5cb9634ec38`, AAB
`457bcbe0a3fddf1731190fb36998755889dc2ab5721c90e2d1309c18871b95f3`);
signed in-place upgrade public 0.42.0/1665 → 0.42.1/1666 with preserved
`firstInstallTime`, certificate and identical on-device synthetic athlete
state mirror; Android WebView final check PASS with 26 CDP screenshots,
6/6 groups, zero external requests and zero JS exceptions.

## Exact-head GitHub CI

The draft PR head is verified by the repository's protected checks: Required
verification aggregate (privacy audit, static verification, three real-Chromium
browser shards, Android verification), Analyze JavaScript/CodeQL, Semgrep
security scan and dependency-review. Final exact-head commit SHA, run IDs and
statuses are appended here after the push and exact-head CI completion; nothing
is merged, deployed, tagged or published.
