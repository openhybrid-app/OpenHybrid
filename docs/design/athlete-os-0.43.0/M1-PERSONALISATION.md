# M1 — Personalisation and visual customisation (0.43.0 implementation evidence)

**Status:** implemented on branch `opencode/0.43.0-m1-personalisation`, stacked
from the reviewed M0 correction head on `opencode/0.43.0-athlete-os`
(`59c4ec36`), package version **0.43.0** / Android `versionCode` **1667**
(provisional identity D16). The frozen 0.42.1 candidate / PR #48 remains
untouched. M2–M7 are not started.

## 1. Delivered scope

| Requirement | Delivered in production | Evidence |
| --- | --- | --- |
| Personal backgrounds, local binary storage | IndexedDB database `HybridAppearanceDB` (demo-namespaced), store `backgrounds`. `appState` holds bounded metadata only under `settings.studio3.backgrounds` (`activeId`, `dim`, `blur`, `focusX`, `focusY`, `zoom`, `scope`, max 3 items). | `js/appearance/backgrounds.js`, `js/studio3/backgrounds-page.js`, `js/studio3/runtime.js`, `tests/athlete_os_043_m1.test.js` |
| Metadata removal and image optimisation | Uploads are validated (JPEG/PNG/WebP/AVIF, ≤12 MiB), decoded, resized to ≤1920 px longest edge and re-encoded through a canvas to JPEG/WebP ≤2.5 MiB. Re-encoding copies pixels only; EXIF/GPS/XMP/comment segments are not carried into the stored blob. | `optimizeBackgroundImage`, browser check marker probe (`GPS_SECRET_TEST` absent from stored blob) |
| Draft editor: preview/crop/focus/zoom/dim/blur/overlay/save/cancel | Backgrounds page with live draft preview, dim (0–85), blur (0–20), horizontal/vertical focus, zoom (100–200), scope (Home / New dashboard / all main screens), Save and Cancel. Cancel/discarded draft writes no metadata and no blob. | `scripts/m1-personalisation-browser-check.mjs`, captures `m1/gallery/04–05` |
| Bounds, errors, recovery | Third image limit prevents a fourth with a clear message; quota/storage failures preserve prior data and report honestly; missing binary after restore/delete surfaces `Image missing` on Backgrounds, the dashboard recovery banner and `data-s3-background="missing"` with Replace/Remove/pack recovery. | Browser check missing-resource flow; captures `m1/gallery/16–17` |
| Backup opt-in / sync exclusion | Ordinary exports/backups carry metadata only (no binary); binary files are never placed in `appState`, localStorage, the SW cache or a preset. An explicit **Export/Import background pack** action is the opt-in portable copy with strict validation and rollback. Future sync treats all appearance data as device-local by default unless explicitly opted in. | `validateBackgroundPack`, `buildBackgroundPack`, browser check pack export/delete/import and invalid pack rejection |
| Contrast / themes / widths | Background layer uses a theme-aware scrim (`0.38 + dim×0.42`, light/dark/AMOLED colour) and Home panels keep 78–92% surface opacity; header gets a readable surface scrim. Checked dark, light, 320, 390 and 1440; 320/200% Backgrounds page has no overflow. | Browser check + captures `06–08`, `14` |
| Themes, accents, density, reset | Existing Studio 3.0 modes/accents/custom hex/surfaces preserved; added `comfortable` (default) / `compact` density; Appearance reset restores mode/accent/surface/density without deleting backgrounds or training data. | `js/theme/tokens.studio3.js`, `js/studio3/appearance-page.js`, browser check density/reset |
| Seasonal polish | Existing Christmas/New Year/Halloween/Easter/Birthday themes remain off by default, reduced-motion aware and suppressed in active workouts. Seasonal automatic launcher icon is a separate opt-in, off by default. | Existing seasonal tests + M1 icon tests |
| Android launcher icons | Added New Year, Easter and Birthday icons (12 total), each with adaptive `mipmap-anydpi-v26` XML, foreground/background/monochrome drawables and manifest `MAIN/LAUNCHER` activity aliases targeting `MainActivity` directly. `Studio3LauncherIconBridge` maps all 12 and keeps verified/atomic/sequential switching, rollback, corrupt-pref repair and no MainActivity disablement. | `android/app/src/main/res/**`, `AndroidManifest.xml`, `Studio3LauncherIconBridge.kt`, `Studio3LauncherIconInstrumentedTest.kt`, `tests/studio3_theme.test.js`, `tests/athlete_os_043_m1.test.js` |
| Seasonal auto icon | `season.iconAuto` default false. When enabled: calendar windows choose Christmas/Halloween/New Year/Easter (and Birthday when birthday opt-in exists), the athlete's base `appIcon` remains stored, native bridge receives the seasonal icon on launch/toggle, and disabling restores the base icon through the verified switch. Web/PWA is explicitly preview-only. | `seasonalAppIconForDate`, `effectiveSeasonalAppIcon`, `syncNativeLauncherIconPreference`, browser check simulated native flow on a December date |
| Dashboard presets | Curated layout-only presets: Balanced, Strength, Running & endurance, Hybrid, Conditioning, Motorsport, Minimal. Named custom save/apply/duplicate/rename/delete with persisted single-level Undo (including deleted preset restoration). Applying writes canonical layout owners in one validated call; presets never touch programmes, history, goals or calculations. | `js/ui/customize.js`, browser check presets flow |
| Cards, size, density, greeting, quick actions | Existing canonical card visibility/order preserved; added card size (standard/compact/spacious), Classic Home preview density, optional greeting (`showGreeting`), and quick-action order/visibility with minimum-one guard and reset. New dashboard and Classic Home render the stored preferences. | `js/dashboard/view.js`, `js/home.js`, `tools`/tests, captures `09–11` |
| Background per preset | A named preset captures the active background id (or empty for none). Applying restores or clears `settings.studio3.backgrounds.activeId`; binary blobs stay in the local store. | Unit + browser check saved Ridge/Plain preset switching |
| Settings experience | New searchable `Settings → Appearance → Backgrounds` page (registry, navigation destination, categories, search keywords/summary). Appearance overview links Backgrounds/Customise Home/Seasonal/App icon with live preview, density, defaults reset; Back returns to Appearance; Customise Home has searchable preset/controls copy; all controls have accessible names and 44px targets. | `js/settings/registry.js`, `categories.js`, `search.js`, `summaries.js`, `render.js`, `settings.js`, `destinations.js`, browser check 320/200% |

## 2. Canonical ownership (R3 resolved, implemented)

- **`settings.ui.home` (`js/ui/customize.js`, settings store)** is the single
  Home layout owner: `order`, `hidden`, `previewDensity`, `cardSize`,
  `showGreeting`, `quickActions` (order/hidden), `presets` (bounded saved
  snapshots, max 12), `activePresetId` marker and single-level `undo`.
- The existing New dashboard Today-card order/hidden stays on its canonical
  `settings.ui.dashboard.cards`; presets capture/apply it inside the same
  validated store transaction (`setMany({ ui, studio3 })`), not a parallel
  store.
- **`settings.studio3` (`js/theme/tokens.studio3.js`, `js/studio3/runtime.js`)**
  owns appearance: mode, accent/custom hex, surface style, density, seasonal
  preferences, app icon + seasonal auto icon, Home readiness/metrics display,
  and background metadata (`backgrounds`). Binary images live outside
  `appState` in `HybridAppearanceDB`.
- **Validation/reset/backup/migration/restore/merge/sync:** all new fields are
  additive optional shapes normalized at read/import; unknown ids, duplicate
  preset/background ids, malformed ranges and oversized lists are dropped or
  clamped. Reset surface preserves saved presets/other surface and records
  Undo; Reset Home preserves background and training data. Export strips
  device-local dashboard presentation; background metadata is portable while
  binaries are never in `appState`. Merge keeps the local device's layout and
  background metadata when already present and fills only missing/default
  values. Future sync is device-local by default for both owners; no third
  store exists.
- **Schema:** no schema v25 bump. `CURRENT_SCHEMA_VERSION` remains **24**;
  v24 profiles and backups validate/migrate/round-trip unchanged.

## 3. Data lifecycle evidence

`tests/athlete_os_043_m1.test.js` covers:

- v24 profile with five-item/four-item nav, Classic/New dashboard, custom
  theme/icon/layout, large history, active strength session, avatar/bodyweight
  settings and malformed settings. Migration keeps schema v24 and preserves all
  existing data; additive M1 layout/preset/background metadata round-trips
  through export/import sanitisation and merge.
- Malformed background metadata, presets, undo, quick actions, card size,
  greeting, density, icon ids and background packs are repaired/rejected
  safely without throwing or losing existing fields.
- A 2400×1200 image bounds to 1920×960; repeated encoding retries stay under
  the 2.5 MiB cap; metadata marker `GPS_SECRET_TEST` is absent from the stored
  IndexedDB blob while the hand-crafted upload carried it.
- `settings.ui.dashboard.experience` and presentation preferences remain
  device-local on export/merge; custom presets/backgrounds never contain binary
  data.

## 4. Verification summary

- `npm run verify` — pass (**5,033 Node tests**, 0 fail; includes typecheck,
  privacy, version/build-id/precache/workflow/theme guards, dashboard register,
  Studio 3 evidence guard, all Node tests and smoke).
- `node --test tests/athlete_os_043_m1.test.js` — **11/11 pass** (includes local IndexedDB round-trip/low-storage failure, cross-tab sync coverage and gallery manifest validation).
- `node scripts/m1-personalisation-browser-check.mjs` — **79 passed, 0 failed**
  (production PWA, isolated synthetic fixture, real Chromium).
- `node scripts/studio3-browser-check.mjs` — **72 passed, 0 failed** (existing
  Studio 3.0 check, extended to twelve icons + Backgrounds 320/200% route).
- `node scripts/studio3-home-browser-check.mjs` — **37 passed, 0 failed**.
- `node scripts/customize-browser-check.mjs` and
  `node scripts/settings-nav-browser-check.mjs` — pass.
- `node scripts/m1-personalisation-capture.mjs` — **18 real production
  screenshots** in [`m1/gallery/index.html`](m1/gallery/index.html) covering
  dark/light, 320/390/1440, 200% text, empty/experienced Home, personal
  background, draft editor, missing-resource recovery, presets, compact
  density, icons, seasonal themes, docking and Classic/New states. Screenshots
  opened and inspected.
- Full real-Chromium inventory (`npm run browser:verify`, 105 checks including the
  new M1 check): **104 passed**; `scripts/training-integrity-browser-check.mjs`
  hit its 360 s kill timeout once under 3-worker contention and passed on
  standalone rerun in **5.5 s** with every assertion green (`EXIT:0`), so all 105
  checks have passing evidence; exact-head CI results are recorded in the final
  M1 report/PR.

### Android verification status

- Static/Node evidence: all new Android XML (manifest, adaptive icons, vector drawables) validated with `xmllint --noout`; Android SDK `aapt2 compile --dir android/app/src/main/res` compiled the full resource set successfully; manifest contains **12** launcher activity aliases
  (Original + 11 alternatives, all targeting `MainActivity`), each icon has
  adaptive XML plus background/foreground/mono vector drawables; bridge ALIASES
  and instrumented test list include New Year/Easter/Birthday; all XML files
  parse (`xmllint --noout`). `tests/studio3_theme.test.js` and the M1 suite
  pass.
- Gradle wrapper JAR and a system Gradle are not present in this worktree, so
  JVM/Android lint and instrumented tests could not be executed locally; this
  is recorded as an environment limitation, not a pass. Physical Pixel 8 Pro
  launcher/adaptive/monochrome/seasonal switching and launcher refresh timing
  remain a human device gate.

## 5. Performance measurements

- `npm run perf:baseline` — pass: first paint online **108 ms** / offline
  **96 ms** (3000 ms budget), DOM bounded as history grows (393 → 79 nodes,
  0.20×), full render offline (79 nodes).
- Background optimisation measurement (Chromium, isolated fixture): 2400×1200
  synthetic JPEG **135,017 bytes** → **1,920×960** JPEG **76,491 bytes** in
  **48 ms**, JS heap ~**41 MB** at measurement. Algorithmic worst-case bounds:
  ≤3 stored images, ≤2.5 MiB each, ≤1920 px edge, ≤12 MiB accepted input.
- Background loading is local IndexedDB only; no network request, no SW cache
  entry for user images and no upload. Missing blobs fail closed to the theme
  background.

## 6. Remaining limitations and gates

- M2 desktop/tablet refinements, M3 shared sync server, M4 nutrition, M5
  coaching, M6 integration and M7 README/release are not started.
- Background pack export is an explicit separate JSON opt-in, not embedded in
  the encrypted OHB archive; ordinary backups carry metadata only and rely on
  missing-resource recovery on another device. This is documented in the
  Backgrounds page.
- Seasonal launcher icon switching is implemented and verified against a
  simulated bridge plus static Android resources; physical Android launcher
  behaviour/adaptive/monochrome rendering is not yet device-verified. Web/PWA
  remains preview-only.
- Real personal photographs were not used; only generated synthetic images.
  Very large/complex photographs still subject to the 2.5 MiB output cap (the
  optimiser retries lower quality/scale and reports failure rather than storing
  an oversized blob).
- No sync client exists yet in M1; the exclusion policy is implemented as
  device-local storage defaults and documented for M3.
