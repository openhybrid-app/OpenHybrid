# Phase B.1.2 — strict strength-goal validation and final release hardening (R16–R18)

*Branch `opencode/athlete-dashboard-0.42-b` · draft PR #46 base `main`
(`fb284d36`) · version 0.42.0 · Android `androidVersionCode` 1665 · schema v24 ·
review candidate only. Continues from B.1.1 head
`ec6a9c96c5bb563c5d75006ce4ab5a7eacb8385a`.*

This register records the R16–R18 independent-review hardening pass. No merge,
deployment, public tag, publication, signing identity change or
branch-protection change is performed. B.1/B.1.1 registers remain in
[`11-b1-correction-register.md`](11-b1-correction-register.md) and
[`13-b11-correction-register.md`](13-b11-correction-register.md).

## R16 — strict strength-goal validation (canonical owner)

### Independent reproduction before correction (on `ec6a9c96`)

`normalizeStrengthGoals` converted fields with implicit `Number()`/`String()`
and `cleanText()` before type checks. Reproduced independently through
`importDashboardTransfer`:

| Input goal row | Before (on `ec6a9c96`) | After (B.1.2) |
|---|---|---|
| `weightKg:true, reps:true` | accepted as `weightKg:1, reps:1`; restore `ok:true` | rejected `invalid-weight`; restore `ok:false`, `error:'invalid-goal-data'`, local state untouched |
| `weightKg:[120], reps:[5]` | accepted as `120 kg × 5`; restore `ok:true` | rejected `invalid-weight`; restore `ok:false`, local state untouched |
| `weightKg:{value:120}, reps:{value:5}` | coerced via `Number(...)`/`String(...)` paths | rejected `invalid-weight` |
| JSON replace with `weightKg:true, reps:true` | `sanitizeImportedStateDetailed` kept `{weightKg:1,reps:1}` with no drop | dropped as `invalid strength goal: invalid-weight`; replace guard rejects before mutation |
| Rollback snapshot / Android mirror with `weightKg:true, reps:[5]` | accepted/normalised to a goal | snapshot `invalid-additive-snapshot`; mirror `malformed-additive-mirror` / `malformed-additive-state`; fallback untouched |

Proof command run **before** touching production code:

```bash
node --test tests/athlete_dashboard_b1_r16_strength_goal_validation.test.js
# on ec6a9c96: tests 4, pass 0, fail 4 (all four new regression groups failed)
```

The four failures on `ec6a9c96` were:
1. `normalizeStrengthGoals` returned `{weightKg:1, reps:5}` for
   `weightKg:true` instead of quarantining `invalid-weight`.
2. Portable restore returned `ok:true` for `weightKg:true, reps:true` instead
   of rejecting the malformed replacement.
3. General sanitizer kept `{id:'g-true', weightKg:1, reps:1}` instead of
   dropping with `invalid-weight`.
4. Rollback snapshot / mirror accepted the malformed primitive row instead of
   failing closed.

The proof log is preserved outside Git in the private candidate
`evidence/r16-before-fix.log`.

### Fix in `js/dashboard/persistence-contract.js`

`normalizeStrengthGoals` now explicitly validates primitive types **before**
any conversion, using strict helpers (`parseFiniteNumericInput`):

| Field | Accepted | Rejected (quarantine reason) |
|---|---|---|
| `id` | non-empty string, trimmed, matching `^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$` | booleans, numbers, arrays, objects, null/undefined, invalid pattern → `invalid-id` |
| `exercise` | non-empty string (cleaned/truncated by text owner) resolving to canonical catalogue name | non-string → `invalid-exercise`; empty/whitespace string → `missing-exercise` |
| `type` | string `actual` or `estimated_1rm` (trimmed) | non-string or unknown value → `invalid-type` |
| `label` | optional string; null/undefined/empty falls back to resolved exercise name | boolean, number, array, object → `invalid-label` |
| `unit` | optional string; missing/null defaults `kg`; `kg`, `lb`, `lbs`, `pounds` (case/space trimmed) | non-string, empty, unknown → `invalid-unit` |
| `weightKg` / `weight` | finite positive number or strict decimal numeric string; `weightKg` when present requires its own valid value; `weightKg` null/missing may fall back to `weight`; canonical kg via weight-unit owner rounded to 2 decimals; finite `0 < weightKg <= 2000` | booleans, arrays, objects, blank/whitespace strings, non-numeric strings (`120kg`, `0x78`, `Infinity`, `NaN`), zero/negative/over-limit → `invalid-weight` |
| `reps` | for `actual`: finite integer `1..10000` as number or numeric string (`"5"`, `"5.0"`); for `estimated_1rm`: missing/null/empty string allowed | actual: boolean, array, object, blank, malformed string, fractional, zero/negative/out-of-range → `invalid-reps`; estimated with any other present reps → `reps-not-allowed-for-estimated` |

Legitimate documented formats are preserved: numeric `weight`/`weightKg`
inputs, decimal numeric strings where previously accepted, `lb`/`lbs`/
`pounds` conversion through the existing weight-unit owner, canonical exercise
resolution, optional label/unit, estimated goals without reps, and legacy
read-only `prGoals` untouched. No destructive normalisation was added; invalid
rows are quarantined with accurate reasons instead of being coerced. The
portable restore path now also exposes the first row-level quarantine reason at
`result.reason` and reports each rejected row in `conflicts`; portable merge
reports rejected rows in `quarantined.goals`, `conflicts` and
`goals.rejected`.

### Verified boundaries (permanent tests)

`tests/athlete_dashboard_b1_r16_strength_goal_validation.test.js` (4 tests,
independent expected literals, full-state preservation assertions) covers:

- **General JSON import/replace/merge:** `sanitizeImportedStateDetailed` and
  `validateImport` drop every malformed primitive field with accurate reason;
  `mergeStates` keeps local goals/rich state and reports rejected rows;
  malformed mixed arrays keep valid siblings only on merge, reject whole
  replacement on restore/replace.
- **Portable dashboard transfer:** `importDashboardTransfer` restore fails
  closed for every malformed field (booleans, arrays, objects, bad strings,
  zeros/negatives) with `invalid-goal-data`, accurate top-level `reason`,
  conflicts/quarantine and byte-identical local/rich state; merge preserves
  local and reports rejects; valid numeric-string control canonicalises;
  explicit `[]` confirmation behavior unchanged.
- **Archive and snapshot recovery:** `buildBackupArchiveBytes`/open +
  `validateImport` produces explicit drop evidence; `restoreRollbackSnapshot`
  fails closed with `invalid-additive-snapshot` and reason.
- **Android mirror + actual recovery bridge:** `androidMirrorRoundTrip` /
  `restoreAndroidMirror` reject malformed primitive rows
  (`malformed-additive-mirror`/`malformed-additive-state`) and return the
  untouched fallback; `restoreStateMirror` refuses the malformed mirror,
  preserves valid local storage and never writes malformed bytes.
- **Split storage:** `splitStateSlices` + compact snapshot + materialize
  round-trip preserves goals/prGoals/history/map consent/preferences.
- **Quota/rollback and normal boot/persistence:** rejected result through
  `commitDashboardTransfer` never mutates live state; save throw rolls back
  exact live bytes; `applyAdditiveContract` (boot/load normalisation) keeps
  valid numeric-string siblings canonical, quarantines malformed rows, is
  idempotent, preserves legacy `prGoals` and leaves input unmutated.
- **Rich fixture preservation:** weeks/draft notes, custom programmes,
  routines, folders, custom exercises, body weight/measurements/wellness,
  photo metadata, activity titles/recordings/links, training maxes, program
  library, map consent, unrelated settings and device-local dashboard
  preferences are asserted byte-identical on every malformed rejection/merge.

The browser R10 group in
`scripts/athlete-dashboard-042-b1-regression-browser-check.mjs` also gained
R16 real-browser checks for `weightKg:true,reps:true`,
`weightKg:[120],reps:[5]`, `reps:true`, `label:true` and a mixed
valid+malformed replacement, asserting the replace toast reason, closed sheet,
no mutation of local/rich state and device-local preference preservation.

## R17 — false-positive regression-test audit

- Fixed the erroneous comma-operator tuples in
  `tests/athlete_dashboard_b1_r10_strength_goals_boundaries.test.js`: they are
  now actual tuple arrays `[['bad', 'goals-not-array'], [{}, 'goals-not-array']]`,
  so both `'bad'` and `{}` values are really exercised (previously both
  collapsed to the same string and destructured to single characters).
- Fixed the same file's weak input-immutability check
  (`JSON.stringify(mixed.strengthGoals.length) === '3'`) to compare the full
  serialized input before/after, and removed a stale missing-field setup that
  asserted a separately constructed object.
- Audited every newly introduced dashboard test and script with a TypeScript
  AST scan for comma operators, literal/constant assertions, missing assertion
  arguments and self-comparisons. Additional ineffective/tautological
  assertions found and replaced with real checks:
  - `tests/athlete_dashboard_a2_analytics.test.js` —
    `area.metricRows || true` always truthy → asserts `Array.isArray(area.metrics)
    && area.metrics.length > 0`.
  - `tests/athlete_dashboard_a3_corrections.test.js` — `... || true` on the
    previous overlay point → asserts the real invariant
    `(value2 - value) === value3` (TSB = CTL − ATL) within `0.001`.
  - `tests/athlete_dashboard_b_production.test.js` —
    `prefs.preferences.indicators ?? true` → asserts no top-level `indicators`
    key (`hasOwnProperty === false`) while `performance.indicators` is checked.
  - `tests/athlete_dashboard_b1_persistence.test.js` — tautological expected
    `'local' in reloaded ? ... : 'next'` → asserts reloaded dashboard
    experience is `'next'` (the restored remote value).
- The AST scan reports no remaining comma-operator or always-true assertion
  patterns in the dashboard tests/scripts. All corrected assertions pass; no
  golden, threshold, timeout budget or gate was weakened.

## R18 — final verification and evidence

### Static / Node / build guards

- `node scripts/athlete-dashboard-042-a2-baseline.mjs` — regenerated
  `docs/design/athlete-dashboard-0.42/phase-a2/baseline.json` and
  `feature-parity-matrix.md` for the changed shipped asset.
- `npm run build-id:gen` — build-id **`b55954c7f0338`**; `npm run precache:gen`
  — `sw.js` regenerated; version remains **0.42.0**, Android versionCode
  **1665**, schema **v24**.
- `npm run verify` — **PASS**: privacy check 0 findings; typecheck; version
  check; build-id/precache checks; workflow/theme/register/Studio guards;
  **5,000 Node tests passed, 0 failed** (4,996 prior + 4 new R16 tests; all
  R17-corrected tests pass); `SMOKE OK`.

### Chromium inventory (§ R18)

`npm run browser:verify -- --concurrency=4` — **all 103 required checks
passed in 1172.5 s** (concurrency 4, 2 bounded 180 s timeout retries passed
unchanged; no assertion weakened). The 103-check inventory is unchanged from
B.1.1; the production B.1 regression check passed **7/7** groups including the
new R16 malformed-primitive browser cases (`weightKg:true,reps:true`,
`weightKg:[120],reps:[5]`, `reps:true`, `label:true`, mixed valid+malformed
replacement) and the R12 polish checks.

### Android private candidate (rebuilt from corrected source)

Private artifacts outside Git in
`OpenHybrid-Private-Migration/candidate-0.42.0-1665-r16/` (the earlier B.1.1
candidate directory `candidate-0.42.0-1665/` and public releases remain
preserved untouched). Existing signing identity used without change; no key or
credential committed.

| Artifact | Bytes | SHA-256 |
|---|---:|---|
| `OpenHybrid-0.42.0.apk` | 5,134,827 | `38ca64e493d11453e3c03ea116bee484a92967e4da93677638345ff8f684df4a` |
| `openhybrid-0.42.0-build1665.aab` | 6,138,454 | `b84dc74881e60e82b5f58e7a33521a9e60035ac3399f5adbb1bbb673a0fe47ac` |
| `OpenHybrid-0.41.2-private-base.apk` (upgrade base) | 4,971,684 | `447aa86f4e102844b9e9cad1beed737bd5b00145c90f15d0041953ed4d20ecba` |

- Signing certificate SHA-256 (unchanged fixed project identity):
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`;
  package `app.openhybrid.android`, versionName 0.42.0, versionCode 1665,
  minSdk 26, targetSdk 36, non-debuggable release, compiled Garmin Personal
  API bridge.
- `verify-android-release.mjs --require-garmin-personal` — **release artifact
  verification OK**.
- Gradle debug (`testDebugUnitTest lintDebug assembleDebug
  assembleDebugAndroidTest`): **BUILD SUCCESSFUL**, **99/99 unit tests, 0
  failures/errors**, lint **0 errors / 88 warnings**.
- Emulator (`openhybrid_sex`, API 36): `connectedDebugAndroidTest` **29 tests,
  0 failures, 3 skipped** (the 3 manual seed/restart gates run separately);
  `scripts/android-personal-upgrade-check.sh` — **PASS** via real AndroidKeyStore
  credential tests (7/7), staged sync (4/4), restart seed 1/1 → force-stop →
  restart verify 1/1; debug 0.41.2→0.42.0 in-place upgrade seed/verify —
  **PASS**.
- Signed in-place upgrades: public **0.41.1 (1663)** and private **0.41.2
  (1664)** base APKs installed/launched, `adb install -r` of new candidate
  `OpenHybrid-0.42.0.apk` succeeded, `dumpsys` shows `0.42.0 / 1665`, same
  `firstInstallTime`, same signing certificate, MainActivity top-resumed;
  log `evidence/signed-upgrade.log`.
- Android WebView (updated debug app, same shipped assets): New dashboard,
  five-item navigation, Analytics Strength chart, History overlay + Android
  Back return, active Resume cockpit + Back return, final Home restored; zero
  external requests and zero exceptions; `evidence/webview-dashboard-evidence.json`
  + screenshots.
- Emulator stopped after verification. Logs under
  `candidate-0.42.0-1665-r16/evidence/` including the pre-fix proof
  `r16-before-fix.log`.

### Exact-head main-target CI

The final corrected head is pushed to PR #46 (base `main`); exact-head CI
results (Required verification, Analyze JavaScript/CodeQL, Semgrep,
dependency-review, privacy/static/Android/browser shards 1–3) are recorded on
PR #46 and in the final handoff once the run completes.

### Stop boundary

No merge to `main`, deployment, public tag, GitHub release, Play Store/public
artifact publication, signing identity change, branch-protection change or
deletion of prior releases/artifacts/review branches was performed. Physical
Pixel 8 Pro acceptance, physical-device signed upgrade, live Garmin/Health
Connect validation and store publication remain manual owner gates.
