# Verification and CI record

**Status:** final 0.42.1 candidate code commit
`84afdfd732ea5ec4b84f174f119e85af20f1c57e` (notification reliability and
workout audit corrections D22–D26 on top of the reviewed R1–R3 baseline
`6420af27077e4208af3f727d27d95c9cbb9bd044`) passed local static verification,
the full 104-check Chromium inventory, contrast/performance/tap-map audits and
private Android candidate verification. Exact-head GitHub CI status is recorded
below. Nothing has been merged, deployed, tagged or published.

## Local static verification

`npm run verify` — **PASS** on code commit `84afdfd7`:

- privacy check / typecheck / version check (`0.42.1`, Android `1666`)
- build-id check (`b2f1389d60cd6`)
- precache check (`sw.js` regenerated; cache
  `openhybrid-v122-merge-h9551a30cf0dc`)
- workflow / theme / dashboard-register / Studio-3 evidence guards
- **5,012 Node tests passed, 0 failed, 0 skipped** (5,011 previous + 1
  cold-start foreground readiness test)
- smoke import/render passed; log copied to private candidate
  `evidence/verify-code.log`.

The A2/A3 baseline inventory snapshot
(`docs/design/athlete-dashboard-0.42/phase-a2/baseline.json`) was regenerated
for the changed shipped-asset digest (`611` shipped assets; aggregate
`a65cd28c2bd5e015ab8856acf8e4e330344af82db3380dd1b1a5990248e2b9ac`); the A2/A3
baseline guards pass and the readable feature-parity matrix is unchanged.

## Android notification + workout audit corrections (D22–D26)

- **D22 native race:** integrated and reviewed the supplied
  `WorkoutReturnGate` patch. `WorkoutReturnGateTest` (10 tests) covers cold start
  waiting for the document, paused-before-posted-callback, page reload,
  foreground reload, page-ready-while-paused, pause-during-foreground, cold
  start pause, repeated taps during reload and stale ticket rejection.
- **D23 History return:** `closeActivities` now supports explicit
  `restoreScroll` without focus return; notification return closes New primary
  History or the Classic History overlay before the preserved-cockpit check.
  Covered by the permanent browser notification matrix and real Android
  `OPEN_WORKOUT` intent return.
- **D24 stale finish/discard tap:** no-timer/orphaned returns always land on
  Train landing and cancel orphan timer ownership. Covered by browser
  finish/discard stale + newer-session checks and real Android intents.
- **D25 cold-start race:** early `hybrid:open-workout` events are queued until
  bootstrap readiness; `timers.js` foreground/visibility consumption waits for
  `initWorkoutLiveNotifications` after timer/rest restoration. Covered by the
  browser cold-start early-return check, `workout_live_notification.test.js`,
  and real emulator force-stop + cold `OPEN_WORKOUT`.
- **D26 duplicate render/write:** removed `launchActiveWorkoutCockpit`'s
  trailing second render/commit; `renderWorkout` syncs the active day pill from
  `selectedDay`. Private before/after measurements: notification return from
  Analytics 2→1 container rebuilds, 12→6 cards, 1→0 state writes, 92→82 ms
  settle probe; real typing stays 0 DOM mutations, set tick 0 card/row rebuilds,
  Analytics area switch 33–52 ms unchanged. Evidence:
  `perf-before.json`, `perf-after.json`.

## Permanent Chromium regression additions

`scripts/ux-active-workout-browser-check.mjs` notification matrix now covers
return from New Analytics, New Plans, New Settings, New primary History,
Classic History overlay and dated previews; programmed, routine-started and
ad-hoc empty workouts (with added exercise/set and incomplete inputs); reload
and cold-start early native return; repeated taps; finish/discard stale taps and
newer-session isolation. Existing suites continue to cover no-plan, partial and
unrated states, keyboard/focus/44px checks and all nine Analytics surfaces; no
assertion was weakened.

## Full Chromium inventory

- **Final code tree local `npm run browser:verify -- --concurrency=4`:**
  **PASS — all 104 required browser checks passed in 1,431.9 s** with **4
  bounded timeout retries** (initial attempts timed out and passed unchanged on
  the single documented retry):
  `c2-observation-browser-check` (180 s),
  `backup-import-browser-check` (420 s),
  `athlete-dashboard-0421-remediation-browser-check` (300 s),
  `touch-target-browser-check` (240 s). No timeout was ignored and no assertion
  was weakened. Log: private candidate `evidence/browser-verify-final.log`;
  report: `evidence/browser-report-final.json`.

## Additional audits

- **Contrast audit:** `npm run contrast:audit` — **PASS**: 1,515 text runs
  measured at 390px across light, midnight, slate, forest and ember; P0 0 · P1
  0 · P2 0; 0 measurable image backdrops skipped; 0 known ratchet rows. Log:
  `evidence/contrast-final.log`.
- **Performance baseline:** `npm run perf:baseline` — **PASS**: first paint
  online 148 ms / offline 152 ms against 3,000 ms budget, DOM bounded as history
  grows 393 → 79 nodes, 30/30 offline legacy hydrations, update/upgrade and
  offline-shell checks pass. Log: `evidence/perf-final.log`.
- **Tap-map audit:** `npm run tap:map` — **PASS** (see private candidate
  `evidence/tap-map-final.log`).

## Android candidate

See [`android-candidate.md`](android-candidate.md) and
[`android-workout-audit.md`](android-workout-audit.md): final private candidate
directory `candidate-0.42.1-1666-workout-return/`; build id
`b2f1389d60cd6`, precache `openhybrid-v122-merge-h9551a30cf0dc`; debug unit
**109/109** (0 failures/errors/skipped), lint **0 errors / 88 warnings**,
instrumentation **29 tests, 0 failed, 0 errors, 3 skipped**; signed release
verification PASS — APK `5,154,421` bytes
`5e7a3737c955db990bb2b13445938d05e9349e811e308a87d731945818dbfe48`, AAB
`6,158,727` bytes
`0f686ea2e9217087899349227c3c296b2af9afbc5ea35dce5a7406504a05c77d`; signed
in-place upgrade public 0.42.0/1665 → 0.42.1/1666 preserved
`firstInstallTime` (`2026-12-28 10:02:42`), certificate and byte-identical
on-device synthetic athlete state mirror (513,209 bytes; SHA-256
`6935dc380c07ac5058969a7ee93b04cf1a0af8f2306d764b16430bb6f9b357d7`); real
Android WebView audit **37 checks PASS** (26 main + 11 lifecycle) with 15
inspected screenshots, zero external requests and zero JS exceptions; refreshed
Android WebView gallery **28 CDP captures** (6 groups, zero external
requests/exceptions).

## Exact-head GitHub CI

Code commit `84afdfd732ea5ec4b84f174f119e85af20f1c57e` — **ALL PASS**:

- **Required verification run `53262813363`:** Classify changes, Privacy audit,
  Web static verification, Android verification, Browser checks **1/3, 2/3,
  3/3** and the Required verification aggregate — all **pass**.
- **Security scanning run `53262813403`:** Analyze JavaScript, CodeQL and
  Semgrep security scan — all **pass**.
- **Dependency review run `53262813360`:** **pass**.

The subsequent documentation/evidence commit changes no shipped runtime asset,
version, schema or candidate artifact, so the candidate artifact remains bound
to exact code commit `84afdfd7`. Final documentation-head checks are recorded
in the PR #48 delivery report.
