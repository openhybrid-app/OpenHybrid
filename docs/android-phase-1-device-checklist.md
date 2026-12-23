# Pixel 8 Pro — Phase 1 physical-device acceptance checklist

**Current release candidate:** OpenHybrid 0.37.1 (Personalisation & Workout Views layout hotfix) · Android versionCode 1655.
**Do not use your primary installation or real training data for destructive
checks.** Keep a current backup. Automated/emulator evidence is recorded in the
Phase 1 acceptance report; only checks on the physical device count here.

Record device build/Android version, APK SHA-256 and result per item.

## 1. Five-minute essential checks

| Check | Steps | Expected outcome |
| --- | --- | --- |
| Upgrade installation | Install candidate APK over installed 0.37.0 or 0.36.1 (same signing key). | Installs without uninstall; existing data remains; no preset is forced. |
| Data preservation | Open app after upgrade. | Home shows existing profile/programme/history; no onboarding or Sex prompt if profile complete. |
| Profile edit | Settings → Profile → edit Name and save. | Name updates Home and Profile; stays after restart. |
| Height & decimal weight | Settings → Profile/Body; enter a decimal height/weight (e.g. `168.5` / `62.4`). | Numeric keyboard/direct entry accepts decimals; saves canonical values; converts correctly if units change. |
| Keyboard dismissal | Tap Done/blur/Back on a numeric field. | Keyboard hides without submitting/reverting the saved value. |
| Android Back | Navigate Home → Settings → Profile → Back; also Back from sheets/modals. | Returns one level at a time; no blank screen/orphan route; focus/scroll returns. |
| Current programme | Open Plans and Active programme. | Active plan, week and next session match pre-upgrade; no duplicate/reset history. |
| Next workout | Open Home/Train. | Today's planned session is correct and Start/Resume opens the cockpit. |
| Installed version/build | Settings → App & support / About. | Shows **openHybrid v0.37.1** and the candidate internal build id. |

## 2. One normal strength session

- Start the planned strength workout; verify current exercise, next set cue and
  previous values.
- Log working sets (weight/reps or time/distance), tick complete, edit a
  completed set, add/remove a set and record RIR/RPE.
- Use the rest timer; lock the screen; wait for the closed-app notification and
  confirm controls; pause/resume the workout; return to foreground.
- Finish the workout; confirm the finish review, saved receipt, History row,
  volume/sets, PR/e1RM presentation (first-ever lift is a baseline, not a PR),
  and progression/next-session suggestion.
- Confirm no duplicated session/history row after repeated taps or restart.

| Expected result | Pass/Fail | Notes |
| --- | --- | --- |
| Set values/effort survive lock/background/restart | | |
| Rest timer uses elapsed time after background and pauses correctly | | |
| Finish saves exactly once; receipt and History agree with analytics | | |

## 3. One outdoor GPS activity

- Choose Run; verify location permission prompt only when starting a real run.
- Start outdoor recording, lock the screen and walk/run a short known segment;
  verify GPS status/accuracy and that no distance is invented during signal
  loss.
- Pause/resume, test lock-screen controls, finish the activity.
- Review distance, moving/elapsed time, average pace, splits and route map;
  reopen from History and confirm route/stream survives offline/restart.
- Cancel a short test run and confirm nothing is saved.

| Expected result | Pass/Fail | Notes |
| --- | --- | --- |
| Permission prompt appears only on explicit run start | | |
| Background/screen-off recording continues honestly | | |
| Finish saves one run; route and metrics match the effort | | |

## 4. Garmin and Health Connect

- Connect Health Connect (selected fields only), grant/deny permission and
  verify grant/revoked handling; disconnect and confirm history remains with
  source labels.
- Configure Garmin Personal API with your own key; run initial sync, repeat
  sync, background sync; verify no duplicate activities/training load when the
  same run arrives from both providers.
- Start a strength session on OpenHybrid while recording the same session on a
  Garmin watch; confirm native strength records are not double-counted and
  ambiguous matches stay reviewable rather than silently merged.
- Change a provider permission/key and verify an actionable error, stale/
  unavailable labels and recovery after reconnecting.

| Expected result | Pass/Fail | Notes |
| --- | --- | --- |
| Sync is repeatable without duplicates | | |
| Missing data stays distinct from zero; stale source is labelled | | |
| Disconnect/reconnect preserves history and credentials stay private | | |

## 5. Backup and recovery

- Create an encrypted backup with a password; test wrong password is rejected
  and leaves local data untouched.
- Configure automatic local backup and WebDAV/Nextcloud (if available); verify
  upload/rotation; check failure/retry message and that the last good backup is
  not replaced by invalid content.
- Preview a backup before restore; perform an isolated restore/merge on a
  spare/secondary profile or after exporting current data; confirm a
  history-only import never changes the active programme.
- Verify restore continuity: active programme, activation, current week,
  progression, unfinished workout, archived programmes, custom routines/
  exercises, equipment setups, preferences, measurements, recovery history and
  reconnection prompts.
- Separate photo ZIP export/import; verify photo images are not expected inside
  the JSON/OHB backup and credentials are absent from backups.

| Expected result | Pass/Fail | Notes |
| --- | --- | --- |
| Wrong password/truncated archive cannot replace working state | | |
| Full restore preserves continuity; history-only import does not switch plan | | |
| Real backup/export works from normal mode; demo mode blocks it honestly | | |

## Try Demo check (physical)

Open `https://openhybrid.app/demo` after deployment approval (or the candidate
build's `/demo` route) on the device while signed in to your real profile:
verify the persistent **Demo mode** indicator, populated Home/Train/Progress/
Plans/History, logging/finishing a sample set, Reset demo, Exit demo returning
to your real profile, and that no real data or connected service is touched.

## Defect reporting template

```
Device / Android / WebView:
Candidate version + build id + APK SHA-256:
Area / screen:
Severity (P0–P3):
Steps to reproduce (synthetic data only):
Expected:
Actual:
Screenshot/video or log excerpt (no personal data/credentials):
Reproducible (always/intermittent):
```
