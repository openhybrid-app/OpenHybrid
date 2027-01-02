# Android notification reliability and workout audit — 0.42.1 candidate

**Scope:** corrective candidate on draft PR #48 (version **0.42.1**, Android
`versionCode` **1666**, schema **v24 unchanged**). No merge, production deploy,
tag, public artifact publication, Play submission or signing-identity change was
performed. Physical Pixel 8 Pro acceptance remains a separate outstanding owner
gate and is not claimed here.

## Method

- **Native race closure:** integrated and reviewed the prepared
  `OpenHybrid-6420af27-workout-return.patch` (`WorkoutReturnGate` +
  `MainActivity` integration) and fixed the JS cold-start/bootstrap seam it
  exposed.
- **Real Android WebView audit:** chromedriver-free CDP on the API 36
  (`openhybrid_sex`, Pixel-class 1080×2400 @ 420 dpi = 412×915 CSS px) headless
  emulator running the debug shell with the exact candidate web assets, pinned
  to the synthetic athlete date/time. Native actions were exercised with real
  `am start -a app.openhybrid.android.OPEN_WORKOUT`, real receiver broadcasts,
  real background/lock/unlock, force-stop + cold start, airplane-mode offline
  launch and real soft-keyboard IME input. 37 functional checks, 15 inspected
  screenshots, zero external requests, zero JS exceptions.
- **Browser regression:** permanent matrix added to
  `scripts/ux-active-workout-browser-check.mjs` covering return from Analytics,
  Plans, Settings, New primary History, Classic History overlay, dated
  previews, routine-started and ad-hoc workouts, reload/cold-start race,
  repeated taps, finish/discard stale taps and newer-session isolation.
- **Native regression:** `WorkoutReturnGateTest` covers cold start, warm
  duplicates, pause-before-posted-callback, reload, foreground reload,
  paused-document resume, and stale-ticket rejection. Existing 29-test Android
  instrumentation suite also run on the API 36 emulator.
- **Calculations:** live set-entry totals, finish summary, History rows and
  Analytics were compared on the same workout, including warm-up exclusion,
  drop set, dumbbell per-hand pair (20 kg × 10 reps = 400 kg), bodyweight
  (working set recorded, zero external tonnage) and partial/independent-side
  tooling covered by the permanent Chromium/unit suites.

## Defects discovered and corrected in this pass

| ID | Severity | Defect reproduced | Root cause | Correction | Permanent evidence |
| --- | --- | --- | --- | --- | --- |
| D22 | **P1** | Notification return while a queued WebView callback had been paused/replaced could lose the tap or deliver it against the wrong page state. | `pendingOpenWorkout` was consumed before the posted WebView callback ran; reload/activity recreation reset `webPageReady` without a generation guard. | `WorkoutReturnGate` ticket/generation gate; `MainActivity` drains inside the WebView queue, resets readiness on `onPageStarted`, saves/restores pending state, and checks trusted same-document `onPageFinished`. | `WorkoutReturnGateTest` (11 tests); browser matrix `reload`/repeated taps; real Android intent return |
| D23 | **P1** | Native notification return from **New primary History** left History displayed over the cockpit (and Classic History overlay remained visible/inerting the bottom dock). | `returnToActiveWorkoutFromNotification` assumed `activeTab === 'workout' && _trainFace === 'cockpit'` meant the cockpit was visible; History did not change those variables and `switchGlobalAppTab` only closed History when `data-dashboard-history="open"`. | Close History before the preserved-cockpit check; `closeActivities` supports explicit `restoreScroll: true` without stealing focus; visibility now requires `view-workout.active` and no History/Settings route. | Browser matrix `New History` / `Classic History overlay`; Android WebView real-intent History return check |
| D24 | **P1** | After **Finish** or **Discard**, a stale notification tap landed on Train with the stale cockpit face mounted (showing the completed workout DOM instead of the landing). | The no-timer stale branch switched tabs but did not force the Train landing face. | Stale branch closes History/Settings and always switches to `trainFace: 'landing'`; orphaned timer identities are cleared instead of opening another session. | Browser matrix `finish/discard stale` and `newer-session` checks; Android WebView cold/warm stale-intent checks |
| D25 | **P1** | **Cold-start notification tap** during JS bootstrap was classified as stale and left the app on Train landing while the timer/rest state restored moments later. Early foreground reconciliation also consumed/cancelled native timer state before restoration. | Native `onPageFinished` only proves the document loaded; JS bootstrap still awaits storage/hydration before `checkActiveTimerOnLoad`/`restoreRestTimer`. The `hybrid:open-workout` listener ran immediately and timers' `app:foreground` listener consumed native events before `initWorkoutLiveNotifications`. | Queue early `hybrid:open-workout` until bootstrap readiness; defer timers' foreground/visibility consumption until `initWorkoutLiveNotifications` after timer/rest restoration. | Browser matrix `cold-start early native return`; `workout_live_notification.test.js` readiness test; real `force-stop` + cold `OPEN_WORKOUT` emulator check |
| D26 | **P2** | Returning to the cockpit from another surface rebuilt the full exercise DOM **twice** and wrote the state again, even though leaving already committed the draft. | `launchActiveWorkoutCockpit()` switched tabs/hydrated/rendered, then unconditionally called `setCockpitActiveDay(selectedDay)`, which committed and rendered a second time. | Removed the duplicate trailing render; `renderWorkout` now synchronises the active day pill from `selectedDay` so no stale active pill remains. | `perf-before.json` / `perf-after.json`; browser matrix returns still preserve inputs/rest/scroll |

No speculative redesign, schema change, new dependency, account/cloud surface
or unrelated roadmap feature was introduced.

## Phase 2 Android workout audit results (API 36 emulator + real WebView)

| Priority | Checks executed | Result |
| --- | --- | --- |
| Active workout logging | Weight/rep entry, complete/undo, live totals, warm-up exclusion, exercise switching + active rail, supersets/circuits (rest after last, progress/completion in place), exercise substitution, pause/resume (inert logging, frozen elapsed/rest), real IME keyboard entry + Back dismissal, finish and discard with Undo/timer cleanup | **PASS** — 37 combined checks; no defect remains open |
| Rest timers & notifications | Native ongoing card posted/updated/cancelled; pause/resume rest; ±15 s; native receiver `REST_ADD` reconciled once; skip; background + lock/unlock continuity; real `OPEN_WORKOUT` return; 30 s expiry; force-stop + cold-start restore; stale tap after finish/discard; repeated taps | **PASS** — real emulator + instrumentation receiver coverage |
| Calculation integrity | Live vs finish summary vs History; warm-up excluded; drop row counted once; dumbbell pair 20×2×10 = 400 kg; bodyweight set adds 0 external kg; existing golden/dumbbell/unilateral/partial/conditioning unit + Chromium suites | **PASS** — no accounting discrepancy found; no schema change |
| General Android usability | 412×915 native viewport + safe-area insets published (48.76 px top / 32 px bottom); no horizontal overflow; Light / Dark / AMOLED and 200% text; bottom nav inside viewport; all five destinations render; Android Back from History/cockpit; airplane-mode offline cold launch; real IME above keyboard | **PASS** — 15 inspected screenshots in private candidate evidence |

## Phase 3 performance and reliability measurements

Measured on the same machine with the deterministic synthetic athlete (390×844
Chromium, 6-exercise workout), before and after D26. Full JSON:
`evidence/perf-before.json` / `evidence/perf-after.json` in the private
candidate directory.

| Measurement | Before | After |
| --- | ---: | ---: |
| Notification return from Analytics — cockpit container clears | 2 | **1** |
| Notification return — rebuilt exercise cards | 12 | **6** |
| Notification return — localStorage state writes | 1 | **0** |
| Notification return — elapsed settle time (120 ms probe) | 92 ms | 82 ms |
| Real typing weight/reps — DOM mutations | 0 | 0 (unchanged) |
| Set tick — card/row rebuilds | 0 cards, 0 rows (1 small container mutation) | unchanged |
| Set tick — state/rest writes | 3 writes (2 state + 1 rest) | unchanged |
| Analytics category switch (9 areas, requestAnimationFrame) | 33–52 ms | 33–49 ms (unchanged) |

No other optimization was applied: typing and set-tick paths already update in
place (zero DOM reconstruction during typing; targeted refresh on tick), the
dashboard analytics model has bounded lazy caches, and no flaky or unmeasured
change was made. Background behaviour relies on the paused WebView plus native
system chronometer/alarm (no continuous JS battery loop); the Android WebView
lifecycle checks above confirm notification continuity, process-death
restoration and offline boot.

## Remaining physical-only gates (not claimed)

- Physical Pixel 8 Pro install/upgrade from public 0.42.0 with owner data.
- Real hardware notification shade/lock-screen behaviour, actual alarm delivery
  timing, battery/Doze, OEM process killing and TalkBack/keyboard hardware
  navigation.
- Live Garmin Connect Personal API / Health Connect accounts and permissions.
- Legal/privacy and store listing review; public version bump/tag/release,
  production deployment and store publication require separate owner approval.
