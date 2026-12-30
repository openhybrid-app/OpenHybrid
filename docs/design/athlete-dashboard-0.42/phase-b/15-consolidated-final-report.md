# Phase B.1.1 — consolidated 0.42.0 release-candidate final report

> **Release status:** this historical candidate report preceded the final
> R16–R18 hardening, protected PR #46 merge, 0.42.0 production deployment,
> `v0.42.0` tag and public APK/PWA release on 30 December 2026. Final release
> evidence is in [`docs/release-0.42.0/README.md`](../../../release-0.42.0/README.md).
>
> **B.1.2 update:** this B.1.1 report is followed by the R16–R18 strict
> strength-goal validation and final-verification pass in
> [`16-b12-strength-goal-validation-and-final-verification.md`](16-b12-strength-goal-validation-and-final-verification.md).


*Review candidate only. Branch `opencode/athlete-dashboard-0.42-b` · draft
PR #46 base `main` (`fb284d36`) · version 0.42.0 · Android versionCode 1665 ·
schema v24 · shipped build-id `bad6c1ba508c1`.*

This is the single consolidated report for the B.1.1 hardening pass (R10–R15)
on top of the accepted B.1 baseline `f9a0a2c5`. It is self-contained with the
detailed registers linked below. No merge to `main`, deployment, public tag,
GitHub release, Play Store/public artifact publication, signing identity
change, branch-protection change or deletion of previous releases/artifacts/
review branches was performed.

## 1. Candidate identity and consolidation

- Public `main` is 0.41.2 at `fb284d360e95ec2315301e411365f2b3c72df1e6`.
  The candidate branch is a linear descendant: `fb284d36` → `04f228f2` →
  `d7d271b6` → `f9a0a2c5` (accepted B.1 baseline) → B.1.1 commits
  `956edaf3`, `ce6463b8`, `fd848c0b`, `831830b6`, `8d5b8cba`, plus the final
  docs/evidence commit. No ancestry-only commits were added and no commits were
  rewritten.
- PR #46 was retargeted from the A.2 branch to `main` as the **one
  independently reviewable 0.42.0 candidate**. PR #44 and PR #45 remain open
  and untouched. Required main-target checks and branch protection were not
  weakened or changed (`enforce_admins: true`, strict checks).
- Exact-head main-target CI on `8d5b8cba` (run
  [`52605315610`](https://github.com/openhybrid-app/OpenHybrid/actions/runs/52605315610)):
  **all pass** — Classify (full non-docs diff), Privacy audit, Web static
  verification (includes `npm run verify`), Android verification, Browser checks
  1/3, 2/3, 3/3, fail-closed Required verification aggregate, Analyze JavaScript
  + CodeQL code-scanning, Semgrep security scan and dependency-review. The
  preceding `831830b6` run exposed two CodeQL high-severity escaping alerts in
  `prototype/athlete-dashboard-0.42-a2/app.js`; both were fixed in `8d5b8cba`
  (escape backslashes before quotes) without touching product gates/tests, and
  the complete suite re-ran green. A subsequent docs/evidence commit exposed
  intermittent CI-load flakes in four browser checks (tablet rail padding
  transition, reload reconciliation, Back/Forward greeting hydration and
  post-reload home hydration); each was investigated, stabilized with bounded
  precondition waits while preserving every assertion, re-run locally, and the
  final test-stabilization commit's exact-head main-target CI suite passed in
  full (recorded on PR #46 and in [`05-verification.md`](05-verification.md)).
  No merge/approval permission blocker prevented candidate preparation or
  verification; owner approval remains the owner decision.

## 2. R10 — `strengthGoals` persistence correction

- Missing field (older v24) is distinct from present-but-invalid: missing
  preserves local goals; `null` reports `goals-null`; wrong type reports
  `goals-not-array`; malformed/mixed rows fail closed with row reasons.
- General JSON replace rejects malformed or mixed goal data before mutation
  with accurate feedback; explicit `[]` over local goals requires a dedicated
  confirmation (cancel leaves all bytes unchanged); older v24 backups without
  `strengthGoals` preserve local goals; legacy `prGoals` remains read-only
  estimated-1RM data. Merge reports invalid/duplicate/identity conflicts
  deterministically and preserves local rows up to capacity.
- All boundaries audited and permanently tested: general replace/merge,
  archive restore, automatic/manual/remote snapshots, pre-import snapshots,
  portable dashboard transfer, Android private mirror + actual recovery bridge,
  split storage, rollback snapshots, older v24 backups, fresh/existing
  installs, quota/save failure rollback and reload. Failures preserve goals,
  `prGoals`, history, programmes, drafts, recordings, map consent and unrelated
  settings.
- Evidence: `tests/athlete_dashboard_b1_r10_strength_goals_boundaries.test.js`
  (7 tests) and the R10 group in `scripts/athlete-dashboard-042-b1-regression-browser-check.mjs`.
  Exact before/after null-goal reproduction and complete restore/transfer
  matrix: [`13-b11-correction-register.md`](13-b11-correction-register.md).

## 3. R11 — all 153 Critical capabilities verified

- `capability-register.json` / `.md`: **766 capabilities** = 731 preserved + 35
  Phase B; **153/153 Critical verified** (144 baseline + 9 Phase B).
- Each Critical carries stable ID, owner, production entry point, Classic and
  New availability, specific executable tests, evidence type, status and manual
  gate. **116** have direct next-dashboard workflow evidence (107 baseline + 9
  Phase B Critical); **37** formerly Classic-only baseline Criticals have
  executable New-shell navigation/return verification (direct New routes or
  reversible New↔Classic↔New switch) in addition to classic-owner action
  evidence. No Critical is inventory-only, file-only or generic/static
  evidence; the 9 new Phase B Critical capabilities have explicit results.
- New permanent check `scripts/athlete-dashboard-042-b1-new-navigation-browser-check.mjs`
  (4 real-Chromium groups) brought the authoritative inventory from 102 to
  **103 checks**. Guard: `tests/athlete_dashboard_b1_capability_register.test.js`.

## 4. R12 — targeted visual polish and gallery

- Analytics categories: 3×3 mobile/tablet grid (9-column desktop), full wrapped
  labels, `aria-label` full category name + current marker, `aria-current`,
  44 px targets and focus outline; chart remains in phone first view above the
  fixed nav; 200% text reflows without horizontal overflow.
- Strength controls: Exercise/Goal/Metric are one bordered labelled group
  (mobile Exercise full row + Goal/Metric paired; 3 columns tablet/desktop;
  compact 2-column at 320 px) with 44 px selects; R1 selected-metric behavior
  unchanged.
- Weekly strip: explicit `Logged`/`Done`/`Planned`/`Missed`/`Active`/`Open`/
  `Rest` state, modality-aware icon, total duration, `2×` multi-session badge
  and total, detailed day dialog session list, full accessible/title labels and
  focus affordance.
- Inspected 320–1440, Light/Studio dark/AMOLED, 200% text, long names, large
  values, empty/active/reduced/stale/rest, all nine Analytics areas. Gallery
  regenerated to **62 indexed entries (53 screenshots + 9 comparison/contact
  sheets)** across 38 groups + 12 accents:
  [`previews/index.html`](previews/index.html) /
  [`previews/manifest.json`](previews/manifest.json). R0 external reference
  archive remains missing/HTTP 401 — no parity claim.

## 5. R13 — private Android 0.42.0 (1665) candidate

- Artifacts outside Git under `OpenHybrid-Private-Migration/candidate-0.42.0-1665/`:
  - `OpenHybrid-0.42.0.apk` — 5,134,403 bytes — SHA-256
    `7c53167f3116d41bf813430a0b7272c68e84ef5895ccb7f19f073b82b29db15b`
  - `openhybrid-0.42.0-build1665.aab` — 6,138,026 bytes — SHA-256
    `0cf0b152ad5176fa05e1d5abe042c779c152c287077d22cae9d2c75f5e37b443`
  - `OpenHybrid-0.41.2-private-base.apk` — 4,971,684 bytes — SHA-256
    `447aa86f4e102844b9e9cad1beed737bd5b00145c90f15d0041953ed4d20ecba`
- Existing signing identity preserved (SHA-256
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`), package
  `app.openhybrid.android`, version 0.42.0/1665, minSdk 26, targetSdk 36,
  non-debuggable release, compiled Garmin Personal API bridge; no key or
  credential committed/published.
- Verification: unit **99/99**; lint **0 errors/88 warnings**; debug/androidTest
  assembly; emulator instrumentation **29 tests, 0 failed** (3 seed/restart
  gates skipped in that invocation and passed separately via restart seed/
  verify 5/5); signed artifact verification with `--require-garmin-personal`
  PASS; signed in-place upgrades from public 0.41.1 (1663) and private 0.41.2
  base (1664) to 0.42.0 (1665) preserve package/cert/firstInstallTime and launch
  OK; debug 0.41.2→0.42.0 upgrade seed/verify PASS; Android WebView New
  dashboard/five-item nav/Analytics/History Back/Resume/Back PASS with zero
  external requests/exceptions.
- Rebuilt from the exact shipped tree after source commit with deterministic
  identical hashes. Full logs/evidence: [`14-android-candidate-and-upgrades.md`](14-android-candidate-and-upgrades.md)
  and private `evidence/RELEASE-EVIDENCE-SUMMARY.md`.
- Publication stopped: physical Pixel 8 Pro acceptance, physical signed
  upgrade, live Garmin/Health Connect validation and store/publication remain
  manual owner gates.

## 6. R14 — consolidation and parity

- Linear ancestry from public `main`; no duplicate/ancestry-only commits; PR
  #44/#45 preserved open; single draft main-target candidate PR #46.
- Reviewed implementation parity is represented by the B.1 (`11-b1-correction-register.md`)
  and B.1.1 (`13-b11-correction-register.md`) registers; no product scope was
  invented beyond the approved R10–R13 fixes and targeted polish. Gates,
  workflows and branch protection were unchanged.

## 7. R15 — final verification summary

- `npm run verify` **PASS**: privacy 0 findings; typecheck; version 0.42.0/1665;
  build-id `bad6c1ba508c1`; precache `sw.js`; workflow/theme/register/Studio
  guards; **4,996 Node tests, 0 failed**; `SMOKE OK`.
- Full local Chromium inventory **103/103 PASS** (1254.1 s, 4 bounded timeout
  retries passed unchanged; no assertion weakened); exact-head main-target CI
  browser shards **3/3 PASS**.
- `npm run contrast:audit` PASS (1,515 runs, P0/P1/P2 0/0/0);
  `npm run perf:baseline` PASS (first paint 112/140 ms, DOM 0.20×, 30/30
  legacy offline hydrations, interrupted/resumed cache upgrade); `npm run
  tap:map` PASS (65/65 origins, 443 probed, 129 declared, 0 defects).
- Offline/PWA/demo and preserved goldens covered by the 103-check inventory and
  Node suites; no golden or test was weakened. Results: [`05-verification.md`](05-verification.md).

## 8. Documentation and evidence index

- [`13-b11-correction-register.md`](13-b11-correction-register.md) — R10–R15
  register, null-goal reproduction, complete restore/transfer matrix.
- [`05-verification.md`](05-verification.md) — commands, results, final CI table.
- [`14-android-candidate-and-upgrades.md`](14-android-candidate-and-upgrades.md)
  — Android candidate artifacts, signing identity, builds, upgrades, WebView.
- [`04-visual-review-and-gallery.md`](04-visual-review-and-gallery.md) and
  [`previews/index.html`](previews/index.html) — R12 inspection + 62-entry
  gallery.
- [`capability-register.json`](capability-register.json) /
  [`capability-register.md`](capability-register.md) — 153-Critical accounting.
- [`06-release-notes.md`](06-release-notes.md) and
  [`docs/release-notes/0.42.0.md`](../../../release-notes/0.42.0.md) — release
  notes; [`07-rollback.md`](07-rollback.md) — rollback plan;
  [`08-physical-device-checklist.md`](08-physical-device-checklist.md) and
  [`09-limitations-register.md`](09-limitations-register.md) — honest manual/
  blocked gates.

## 9. Release sequence (not executed)

1. Owner reviews PR #46 exact-head CI, this report, the 62-entry gallery and
   both correction registers, plus manual physical/provider gates.
2. Owner approves merge of the exact green head to `main` (squash, approved
   identity, no bypass).
3. Only after separate explicit owner approval: follow `docs/DEPLOYMENT.md`
   manual web deployment, create the annotated release tag/GitHub release and
   publish the already-verified Android APK/AAB; store submission remains a
   further explicit approval.

## 10. Rollback plan

- Experience rollback: Settings → Appearance → Personalise further → Classic
  (or Personalise switch) restores classic navigation/renderers without data
  loss; details in [`07-rollback.md`](07-rollback.md).
- Build rollback: revert Phase B/B.1.1 commits or deploy previous verified
  0.41.2 build; schema v24 unchanged, older builds ignore additive fields.
- Persistence rollback: missing goals preserve local; malformed/`null` fail
  closed; explicit `[]` requires confirmation; snapshot/atomic save rollback
  restore exact bytes; Android mirror/bridge fail closed without overwriting
  raw invalid mirror; split storage round-trip preserves root additive fields.
- Release rollback: no merge/deploy/tag/publish performed; prior releases and
  artifacts remain preserved.

## 11. Blocked and manual gates (honest status)

- R0 external reference archive missing/live URL HTTP 401 — visual parity
  blocked/unverified; directional A.3.1 preview only.
- Physical Pixel 8 Pro arm/touch/safe-area/offline acceptance and physical
  device signed in-place upgrade — open manual owner gates.
- Live Garmin/Health Connect account validation — open manual owner gate.
- Public Android release publication, Play Store submission, GitHub release/tag,
  web deployment — blocked pending explicit owner approval; nothing published.
- Physical-device/legal/media rights and store publication are human gates;
  emulator/automation evidence does not simulate them as done.

## 12. Stop boundary

Stopped before merge to `main`, deployment, public tag, GitHub release, Play
Store/public artifact publication, signing identity changes, branch-protection
changes and deletion of previous releases/artifacts/review branches. Only the
draft PR branch commits/evidence and private candidate artifacts outside Git
were updated.
