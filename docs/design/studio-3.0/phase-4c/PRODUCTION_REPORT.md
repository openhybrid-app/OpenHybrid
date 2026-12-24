# Studio 3.0 — Phase 4C production implementation (M1–M6)

**Status:** production implementation on draft branch
`opencode/studio-3.0-phase-4c`, stacked on PR #29 closeout
`ac3ebd78f73e81efc28f1182b812028be49222d8`. **Not merged, not deployed, not
released, not tagged and no signing changes.** PR #29 remains a draft
prototype/design PR. Owner acceptance and physical Android acceptance remain
manual gates.

## Milestones implemented

| Milestone | Production implementation |
|---|---|
| **M1 foundation/design tokens/preferences** | `js/theme/tokens.studio3.js`: pure appearance model with Follow system / Light / Dark / AMOLED black, 12 named accents + Custom, neutral/tinted surfaces, accessibility-derived colours (ordinary text ≥4.5:1, large/non-text ≥3:1, named light accents prefer deeper action + white ink), legacy `theme`/`palette` compatibility mapping, seasonal window model + Easter computus + optional stored birthday, and DOM token application. Device-local additive preference object `settings.studio3` with `defaultStudio3Prefs()` / `normalizeStudio3Prefs()`; no schema version bump (remains v23). |
| **M2 shell/navigation/Home/Train/active entry/recovery** | `js/studio3/runtime.js` initializes tokens, seasonal layer and settings sync after boot; `css/studio3.css` loaded last provides Studio 3 shell/Today/week/train styling without replacing existing components. Home readiness/metrics/sections preferences wired into `js/home.js` and `js/home/home-model.js` while preserving existing calculations and granular Customise Home. Legacy Look controls (`setTheme`/`setPalette`) stay synchronised with the canonical Studio 3 prefs. |
| **M3 active logger/autosave/completion** | Durable debounced draft autosave (800 ms) for typed set/notes/run inputs; pending autosave flushes on `pagehide` and hidden visibility; in-flight completion guard prevents manual tap / one-tap / RIR auto-completion duplicates; stripe no longer overlaps the set number or shifts row alignment. Existing session recovery, logger modes, safe areas, keyboard, orientation and Android Back are preserved. |
| **M4 Progress/programming** | Studio 3 theme layer applied to Progress and Plans/editor surfaces (chart/axis contrast, pin wrapping, flat surfaces) without changing analytical models, ranges, destinations, program data or progression semantics. Existing Plans copy/terminology and tests are preserved; no competing calculation engine. |
| **M5 extended surfaces** | Global Studio 3 token layer and shell styling apply across History, Library, Run, recovery and other existing destinations; existing module gates and every analytical destination are preserved. Destination statuses updated in `phase-b.1/DESTINATION_REGISTER.md` (**133 = 118 live (4/5/59/50) + 11 orphan + 4 alias**). |
| **M6 Settings/personalisation/seasonal/icon/backup/onboarding/share** | New canonical Settings page `appearance` (**Appearance & Personalisation**) plus subpages `appearance.home`, `appearance.icons`, `appearance.seasons` (`SETTINGS_PAGES` 14, destinations 133). `js/studio3/appearance-page.js` renders live preview, modes, surfaces, 12 accents + custom HEX/colour picker/recent/apply/cancel/reset (no engine diagnostics), Home readiness/metrics/reorder/hide/restore (weekly calendar pinned below Today), 9 app icons + mask/monochrome previews + confirm/reset, and seasonal controls (Off default, Automatic/Always-on, Preview, subtle/festive, animations, show during workouts, optional birthday, restore). Seasonal decorations sit behind content, never block interaction, respect reduced motion, hide during active workouts/GPS by default, and never change the launcher icon automatically. Import sanitisation covers `settings.studio3`; backup/restore compatibility preserved; Android launcher icon preference uses native activity-alias bridge (below). |
| **M7 acceptance** | Automated verification is in place; final acceptance and physical-device gates remain outstanding (see below). |

## Compatibility and rollback

- **Stored data:** existing `appState` and schema v23 are unchanged. `settings.studio3` is additive and validated; absent preferences derive from legacy `theme`/`palette`, and legacy fields remain mirrored for compatibility. Existing custom Home order/visibility, settings, program data, workouts, drafts, calculations, Garmin/Health Connect/GPS, exercise IDs and backup payloads are preserved.
- **Import/backup:** `sanitizeImportedStateDetailed` validates/normalizes `settings.studio3` and drops malformed values; all existing backups with or without Studio 3 prefs import safely. No new secrets, network, account or remote assets.
- **Rollback:** revert production branch commits. The additive preference object and four new destination rows can be dropped; legacy settings/routes and all historical data remain valid. No destructive migration or history rewrite is involved.
- **Android identity:** package `app.openhybrid.android` and signing certificate are unchanged. The branch bumps the public candidate version to **0.40.0** with explicit Android `versionCode` **1660** to satisfy the production version-bump gate; this is **not** a release, tag or deployment (published production remains 0.39.0/1659). Original launcher resources remain; the launcher entry is declared through nine `activity-alias` entries (only Original enabled initially) targeting the non-exported `LauncherIconActivity` trampoline, with `Studio3LauncherIconBridge` repairing state on launch and switching components with `DONT_KILL_APP`. MainActivity remains enabled for existing explicit intents and keeps its active WebView/session. Pinned launcher shortcuts may take a launcher refresh; physical acceptance is required.

## Verified checks

Run in the production worktree:

- `npm run verify` — passed (typecheck, version/build-id/precache/workflow/theme/evidence guards, smoke, **4,583/4,583 Node tests**).
- `node scripts/studio3-browser-check.mjs` — **55/55 assertions** across synthetic and fresh-install contexts: legacy dark mapping, token application, legacy theme/palette synchronisation, Home metrics preference, appearance modes/accents/custom HEX validation/cancel/reset, reload persistence, Home customisation + pinned week, icons confirm/cancel/reset/previews, seasonal off-default/on/preview/restore/workout suppression, active draft debounced autosave and pagehide flush, new-install Follow-system/light defaults, 320px 200% no horizontal overflow and accessible names on all four appearance pages.
- Focused existing real-Chromium checks passed: `settings-nav`, `settings-components`, `settings-interaction`, `settings-navigation`, `customize`, `theme-visibility`, `home-today`, `v7-home-train`, `wlc05-effort`, `session-outline`, `train-landing`, `ux-active-workout`, `progress-hub`, `plans-3`, `program-editor`, `backup-import`, and `contrast-audit`/`touch-target` as recorded below.
- Manual rendered review of production Home (dark/light 390 and desktop 1440), Progress, Plans, Active workout (light 390) and Settings → Appearance & Personalisation was performed with synthetic fixture data; layout hierarchy, contrast, stripe/set alignment and dense Home/metrics remain readable.
- Full `npm run browser:verify` (92-check inventory including the new Studio 3.0 check) result is recorded in the delivery summary for this branch. Actual Android native build/launcher switching is **not** claimed from browser tests.

## Outstanding limits / owner gates

1. **Physical Android acceptance:** install a local debug/release build on a Pixel 8 Pro (and at least one other launcher) and verify alias switching, launcher refresh, pinned shortcut behavior, active workout/GPS continuity, Android Back, IME, safe areas, orientation and offline launch. Native Gradle/Kotlin build was not run in this environment; Android XML/manifest/bridge consistency is covered by Node tests.
2. **Web/PWA:** launcher icon selection cannot change a browser home-screen icon; the preference and preview remain device-local for Android.
3. **Owner review/merge/deploy/release:** no merge, push to production, deploy, release, tag or signing change is performed. PR #29 remains separate prototype work.
4. **No fabricated physical results:** Garmin/Health Connect/GPS/real-device launcher behavior remain human maintainer gates.

## Traceability

- Destination register: [../phase-b.1/DESTINATION_REGISTER.md](../phase-b.1/DESTINATION_REGISTER.md) (133 production destinations; M1–M6 statuses updated).
- Prototype closeout, design specs, verification matrix and physical checklist: [../phase-b.1/CLOSEOUT.md](../phase-b.1/CLOSEOUT.md), [../phase-b.1/VERIFICATION.md](../phase-b.1/VERIFICATION.md), [../phase-b.1/PHYSICAL_ACCEPTANCE.md](../phase-b.1/PHYSICAL_ACCEPTANCE.md), [../phase-b.1/ANDROID_ICON_FEASIBILITY.md](../phase-b.1/ANDROID_ICON_FEASIBILITY.md).
- Curated visual evidence remains **24 images / 8,405,747 bytes (8.02 MiB)** under the 10 MiB committed budget; no new committed screenshots were added in production implementation. Reproduce checks with `node scripts/studio3-browser-check.mjs` and `npm run verify`.

## Pixel 8 Pro physical acceptance process

Use the full manual checklist in
[../phase-b.1/PHYSICAL_ACCEPTANCE.md](../phase-b.1/PHYSICAL_ACCEPTANCE.md) with
synthetic fixture profiles only (never real athlete health data):

1. Install an owner-approved local build of this branch on a Pixel 8 Pro (same
   package `app.openhybrid.android`, existing signing identity, verify
   versionCode unchanged) beside a fresh-install/secondary Android device.
2. **Launcher icons:** verify Original on fresh install; switch through all nine
   icons with confirmation each time (Cancel keeps current); check launcher
   refresh, adaptive mask/themed icon, reboot/force-stop persistence, upgrade
   from prior release with pinned shortcut, and exactly one launcher entry.
   Exercise an active strength workout, rest timer and GPS run during an icon
   switch to confirm no session/data interruption; verify state repairs safely
   from invalid prefs.
3. **Appearance:** test Follow system live dark/light switching, Light/Dark/AMOLED,
   all 12 accents + custom picker/HEX/IME/invalid HEX/cancel/reset, neutral vs
   tinted, high-contrast/large text, rotation and Android Back.
4. **Home/Active:** readiness modes, metric selection, section reorder/hide and
   restore; type a set weight without blur then background/kill/reopen to
   confirm the draft autosave restores; verify RIR auto-completion and manual Log
   never duplicate a set; verify complete exercise navigation, safe areas,
   keyboard/decimal input, landscape and Android Back.
5. **Seasons/backup:** Off default; Automatic window boundaries by device date;
   Preview; reduced motion/animations off; decor hidden during active workout/GPS
   by default; show during workouts toggle; birthday opt-in with/without stored
   DOB; launcher icon never changes automatically. Export/import a local backup
   with Studio 3 preferences set and confirm round-trip, legacy migration and
   rollback safety.
6. Record device model, Android/launcher versions, build versionCode, screen
   scaling, exact steps and pass/fail evidence; attach to the draft production
   PR for owner approval. Do not simulate these gates as automated browser
   results.
