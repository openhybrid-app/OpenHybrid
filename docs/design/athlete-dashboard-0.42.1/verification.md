# Verification and CI record

**Status:** local verification complete / full browser suite and exact-head
GitHub CI results are appended before delivery. Nothing has been merged,
deployed, tagged or published.

## Local static verification

`npm run verify` — **PASS** on the candidate tree:

- privacy check / typecheck / version check (`0.42.1`, Android 1666)
- build-id check (`b00cc121b04ac`)
- precache check (`dashboard-remediation.css` added to the precache roots;
  offline-styled assertion passes; final cache `openhybrid-v122-merge-h...` per
  generated `sw.js`)
- workflow/theme/register/completion guards
- **5,003 Node tests passed, 0 failed** (includes new
  `tests/athlete_dashboard_0421_remediation.test.js`)
- smoke import/render passed

## Permanent Chromium regression additions

- New script:
  `scripts/athlete-dashboard-0421-remediation-browser-check.mjs`
  — **5 groups PASS**:
  1. full-width layout/gutters/hero/chart measurements at 320/360/390/412/448/
     768/1024/1440 and 200% viewport clipping
  2. unified range controls (7 primary + Completed weeks select; persistence;
     exact dates; no duplicate visible range control)
  3. primary History destination (persistent dock, active state, detail Back,
     re-tap top, browser Back/Forward, Android Back, Home scroll memory)
  4. Home restoration (quick actions, live fast, modules, classic customise,
     alternative workout chooser)
  5. Analytics depth restoration (full Progress hub/share, real Week/Month/Year
     reviews, 19 canonical legacy contexts inside New with persistent nav/Back,
     Settings Bodyweight/Measures links)
- Updated existing scripts to assert user-facing corrected behavior instead of
  accepting regressions: production dashboard check (History primary;
  completed-weeks selector; explicit Strength report opens canonical section),
  B.1 new-dashboard workflows (History tab returns via Dock; root back hidden),
  B.1 navigation (Bodyweight/Measures open canonical owners).
- Inventory is now **104** checks; baseline snapshots updated.

## Existing browser suite

Full local `npm run browser:verify -- --concurrency=4` result: **103 of 104
checks passed**; `scripts/athlete-dashboard-042-b1-regression-browser-check.mjs`
exceeded its 300s bounded timeout under concurrent load (emulator plus other
browser jobs running alongside this 30-minute suite; four bounded retries were
exhausted) and was killed. The unchanged check was then re-run alone on the
final tree and **PASSED all 7 groups** (`b1reg-final.log`). Final-tree targeted
checks also passed: production dashboard check **8/8**, remediation check
**5/5**, B.1 new-dashboard workflows **5/5**, B.1 new-navigation **4/4**.
Existing 103 checks retain their original coverage; no assertion was weakened
or removed (edits adapt tests that previously asserted the defects listed in
the defect register). Exact-head CI below runs the complete inventory on the
final pushed tree.

## Android candidate

See [`android-candidate.md`](android-candidate.md): debug unit **99/99**, lint
**0 errors/88 warnings**, instrumentation **29 tests 0 failed/3 skipped** on
settled rerun (final tree), signed upgrade public 0.42.0/1665 → 0.42.1/1666
with preserved firstInstallTime/certificate, final release artifact verification
PASS (APK `ed64058e…`, AAB `4316b292…`), Android WebView interactive/CDP PASS
(after one transient cold-launch reload timeout; unchanged rerun passed).

## Additional audits

- **Contrast audit:** `npm run contrast:audit` — **PASS** (1,515 text runs
  measured at 390px across light, midnight, slate, forest and ember; 0 P0/P1/P2
  findings; 0 measurable image backdrops skipped; no new low-contrast text).
- **Performance baseline:** `npm run perf:baseline` — **PASS** including
  30/30 offline legacy hydrations, direct index host, blocked-update,
  interrupted-install and installed-client upgrade checks; first paint not
  render-blocked (online 144ms / offline 156ms, budget 3000ms); DOM bounded as
  history grows (393 → 79 nodes, 0.20×) and fully offline render.
- **Tap-map audit:** `npm run tap:map` — **PASS**: **65/65 origins reached ·
  443 probed · 129 declared · 0 defects**.

## Exact-head GitHub CI

The draft PR head is verified by the repository's protected checks: Required
verification aggregate (privacy audit, static verification, three real-Chromium
browser shards, Android verification), Analyze JavaScript/CodeQL, Semgrep
security scan and dependency-review. Final exact-head statuses and run IDs are
recorded on PR #48 and in the delivery report; nothing is merged, deployed,
tagged or published.
