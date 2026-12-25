# Studio 3.0 Phase B.1 — Physical Android acceptance checklist

**Not executed in Phase B.1.** These are human/manual gates for a future
approved production implementation, particularly M6 (launcher icon) and M4
(active logger). Simulated browser checks are not a substitute. Never use real
athlete health data for testing; use synthetic fixture profiles and reset between
runs. Record device model, Android build, launcher name/version, build
versionCode and screen scaling.

## Devices

- **Primary:** Google Pixel 8 Pro (current stable Android, current Pixel
  Launcher, gesture navigation + 3-button navigation, portrait/landscape).
- **Secondary:** at least one older Android/API level supported by the app and
  one non-Pixel OEM launcher (e.g. Samsung One UI / Xiaomi / OnePlus) because
  launcher refresh behaviour and launcher masks differ.
- Tablet/foldable if supported (optional): check large-screen layout and icon
  refresh.
- Test with system font size defaults, large (130–200% if available), display
  size large, light/dark system theme, reduced motion/animations off, battery
  saver.

## A. Launcher icon — fresh install and completeness

- [ ] Fresh install shows **Original** icon, correct name, no duplicate launcher
      entry in app drawer or home screen.
- [ ] Only one launcher alias/entry is enabled after install (verify via app
      info/test tooling, or observable single entry).
- [ ] All nine icons appear in the picker with distinct, crisp artwork and
      readable names: Original, Studio, Midnight, Arctic, Signature Teal,
      Performance Blue, Stealth, Christmas, Halloween.
- [ ] Each icon adapts correctly to the launcher mask (circle/squircle/rounded/
      teardrop) without clipping the brand mark; safe zone respected at all
      launcher sizes, including app drawer and search.
- [ ] Android 13+ themed/monochrome icon renders the single-colour layer legibly
      when “Themed icons” is enabled; disabling themed icons reverts to full
      colour icon without losing selection.
- [ ] Selecting an icon shows the confirmation dialog; Cancel leaves current
      icon and preference unchanged; Confirm updates app drawer/home icon (note
      refresh latency honestly, e.g. seconds or launcher restart not required).
- [ ] Restore Original shows confirmation, restores Original, and persists.

## B. Launcher icon — switching, persistence and repair

- [ ] Switch through every icon once; each completes without crash, data loss or
      duplicate launcher entry.
- [ ] Reboot device; selected icon persists; app launches normally; no blank/
      generic icon.
- [ ] Force-stop app then launch from launcher; selected icon persists.
- [ ] Clear app data / reinstall: preference resets safely; launcher resolves
      without two entries; next launch repairs to Original.
- [ ] Simulate interrupted switch (kill app between enable/disable calls via
      test hook or developer tooling): next launch has exactly one valid launcher
      entry and repairs to stored icon or Original without losing data.
- [ ] Corrupt/invalid icon preference value (test fixture/prefs edit): app starts
      safely, falls back to Original, repairs component state, leaves workout
      data untouched.
- [ ] Upgrade from the previous released build (same package/signing) on top of
      an existing installed app with home-screen shortcut/folder pinned: no lost
      launcher icon, no duplicate; previous data intact; Original resolves as the
      existing identity or documented migration works.
- [ ] Downgrade/rollback test per M6 policy: no crash/blank launcher; document
      behaviour.

## C. Launcher icon — shortcuts, notifications, deep links, sessions

- [ ] Static launcher shortcuts (long-press app icon) still open the right
      destinations; icons/labels remain sensible after changing app icon.
- [ ] Pinned launcher shortcut created before icon change: note whether its
      icon updates (expected: may retain old icon). App still opens correct
      screen; no crash.
- [ ] App shortcut/widget references do not duplicate activities; recents card
      shows selected icon/app name and one task.
- [ ] Notification permission / existing notification flows unchanged; small
      status-bar icon renders correctly; notification large icon/app identity
      not blank after icon switch.
- [ ] Local rest/reminder/finish notification still fires with correct content
      while app backgrounded/foregrounded and after icon change.
- [ ] Deep link (hash/local route) cold start and warm start before and after
      icon switch land on the correct screen/task; no duplicate main activity.
- [ ] Share/import intents still resolve to the app; no duplicate chooser entry.
- [ ] While an active workout/draft exists, attempt icon switch: control is
      disabled/blocked or deferred with clear copy; workout data is not lost.
- [ ] While paused/rest timer active: icon switch blocked or rest continues
      reliably; no session interruption.
- [ ] While GPS run/foreground tracking is active: icon switch blocked/queued;
      location notification and tracking continue; no duplicate service/task.
- [ ] After finishing/discarding session, deferred switch applies correctly.

## D. Appearance and personalisation (Android)

- [ ] Follow system switches live when OS dark/light changes (app foreground and
      background→foreground); new install defaults to Follow system.
- [ ] Light, Dark, AMOLED black explicit modes apply immediately and persist;
      AMOLED true black page with readable separated surfaces; no pure-black
      text on surfaces.
- [ ] 12 named accents + custom colour picker + HEX entry work with native
      keyboard/IME; decimal/hex characters accepted; invalid HEX (e.g. `#12zzzz`,
      partial) shows error and Apply disabled; Cancel leaves current appearance;
      rotation/keyboard does not lose sheet state incorrectly.
- [ ] Recent colours cap/persist correctly; Reset to Teal and Reset appearance
      defaults behave as specified; system Back dismisses sheets without saving.
- [ ] Neutral vs tinted surfaces visibly distinct; text/controls legible with
      high-contrast Android accessibility settings if supported.
- [ ] Customise Home: readiness Auto/Compact/Expanded correct at phone/tablet;
      start/resume action visible without scrolling on Home at supported phones;
      reorder up/down buttons screen-reader labelled; switch hide/show; caps
      toasts; restore defaults; protected Today/active recovery cannot be hidden
      or reordered.
- [ ] Home with active draft after process death shows Continue/Review and
      resumes draft correctly; discard confirmation works.
- [ ] Seasonal themes: default Off; Automatic windows evaluate with device date/
      timezone; change device date to Dec 31/Jan 1 boundary (or test build hook)
      and verify off-season/New Year transition; preview does not overwrite
      chosen accent/theme permanently; accent override on/off; animations off
      and Android “Remove animations”/reduced motion disable snowfall; decor
      hidden on Active workout by default; enabling “Show during workouts” shows
      decor without covering controls/charts; restore normal returns chosen
      appearance; launcher icon does not change automatically.
- [ ] Birthday: without stored DOB no birthday celebration; with stored DOB it
      only activates when explicitly enabled on matching date; Feb 29 policy
      observed as documented.
- [ ] No new network requests on these screens (observe proxy/logcat); no
      permissions requested.

## E. Active workout logger on device

- [ ] Start workout from Home; primary Log set visible without scrolling on
      Pixel 8 Pro and a small supported phone at 320–430 CSS px wide and
      typical heights.
- [ ] Focus weight field: real keyboard opens; page resizes/scrolls so current
      input, effort and Log set remain reachable; decimal entry works with locale
      decimal separator/comma or dot as supported; keyboard Next/Done moves
      sensibly; back closes keyboard first, then leaves only per confirm.
- [ ] Log set → immediate Undo toast action tappable within timeout; Undo
      restores values; double-tap Log set does not log twice; rapid submit
      idempotent.
- [ ] Edit set sheet: update weight/reps, save, ledger updates; Cancel leaves
      set; skip set behavior; Undo from toast.
- [ ] Repeat previous set; RIR 0 / optional effort; unilateral left/right
      independent completion and values; drop/AMRAP/assisted/timed/tempo
      scenarios render and log sanely; plate calculator; substitution; exercise
      and session notes save.
- [ ] Pause/resume freezes elapsed/rest visibly; rest timer continues with screen
      off/background where supported (countdown/alerts), notifications correct.
- [ ] Leave workout mid-session (Home/Back/process death/relaunch): draft with
      logged sets recovers; Home shows active-session card; Resume restores
      state/inputs; discard asks confirm; no duplicate logs.
- [ ] Finish early confirm; review/finish screen; Save & finish adds completed
      session to History once; post-save Undo returns to review without
      duplicating; ring/notification cleanup.
- [ ] Native Back gesture, rotation, split-screen/PiP (if applicable), incoming
      call/app switch mid-session preserve state and inputs.
- [ ] TalkBack: fields, effort buttons, Log set, Undo, edit dialog, menus, sheet
      labels understandable; 200%/large font usable; touch targets ≥44dp.
- [ ] Workout calculations/history summary unchanged vs baseline fixtures
      (except approved new metadata); skipped/warm-up sets counted as before.

## F. Progress and Plans on device

- [ ] Period labels 7D/30D/3M/1Y/All/Custom all usable by touch/keyboard;
      default 30D; Custom date pickers and Apply/Cancel behave; custom range
      persists view state only; real analytics numbers match baseline model
      fixtures and estimates labelled.
- [ ] Primary chart visible immediately on phone; chart values/readouts
      readable; no horizontal page overflow; charts don't trap scroll/gestures.
- [ ] Headline metric switch, supporting metrics, records tabs, muscle map,
      tools sheets (measurements/review/projections/set effort) preserved and
      reachable.
- [ ] Plans: 8-week timeline fits without clipped nodes; long programme (>8)
      scrolls horizontally with Earlier/Later controls; week/month calendars
      select days; moved markers; selected day Start/Preview/Reschedule works.
- [ ] Programme editor save persists across app restart; discard confirm; long
      names wrap; 10+ exercises scroll; add exercise search; reorder; set/reps/
      effort/rest/superset/tempo/substitution edit; duplicate routine; phase
      add/remove/weeks; seven-day schedule; progression/deload fields; saving
      reads back correctly; existing programs unaffected; backup/restore retains
      edits.
- [ ] Back/rotation/keyboard within editor preserve draft or explicitly confirm.
- [ ] All production destinations reachable with Back chains per
      `DESTINATION_REGISTER` smoke (especially settings leaves, backup,
      connected apps, recovery, history); no dead links from new shell.

## G. Cross-cutting device checks

- [ ] PWA/browser Android (if applicable): icon picker explains Android-only
      launcher behaviour; no broken control; theme/appearance works in browser
      and installed PWA; offline launch/update intact.
- [ ] Reduced motion: seasonal animations, transitions and any chart animation
      disabled/harmless.
- [ ] Dark/light system switch while app open: Follow system updates; chart/
      card contrast still readable; no flash of unreadable text.
- [ ] Performance: cold start, screen transitions and Home/Progress scroll feel
      responsive on Pixel 8 Pro and secondary device; seasonal layer and SVG
      backgrounds show no visible jank; memory/battery no regression; release
      APK size delta recorded with approval.
- [ ] Backup/restore: create local encrypted backup with custom appearance/Home/
      seasonal/icon prefs; restore on clean install → appearance/Home/seasonal
      prefs restored; icon selection handled per policy (device-local:
      confirm/reset as documented); no data loss; old backup restore still
      works.
- [ ] Export/import JSON round-trip preserves new prefs or fails with clear
      validation report; unknown fields harmless.
- [ ] Privacy: no real user data/logs/screenshots in test artifacts; privacy
      checks/hooks pass; no new permissions; no network from appearance/season/
      icons.

## Sign-off record (complete during future implementation)

- Tester / date:
- Device model / Android / launcher / app versionCode:
- Passed sections / failed items with defect links:
- Open risks accepted by owner:
- Evidence location (synthetic data only):
