# Studio 3.0 Phase B.1 — Android app icon picker: production feasibility specification

**Status:** feasibility / production design only. Phase B.1 **does not** modify
`AndroidManifest.xml`, `build.gradle`, mipmap resources, signing, package id
(`app.openhybrid.android`), versionName/versionCode, shortcuts, notifications or
`MainActivity`. The prototype shows nine original SVG icons; no Android code
was changed or device-tested.

## 1. Goal and constraints

Allow the athlete to choose one of nine original OpenHybrid launcher icons
(Original, Studio, Midnight, Arctic, Signature Teal, Performance Blue, Stealth,
Christmas, Halloween), with adaptive layers, safe zones, launcher mask previews
and a monochrome preview, **independently of accent colour or seasonal theme**,
device-local only, with no network/account/server involvement and no automatic
icon changes.

Constraints:

- Android launcher icon switching is only possible on Android by enabling/
  disabling launcher `<activity-alias>` components; iOS/Safari/Chrome PWA
  cannot programmatically change home-screen icons. The setting is Android-only
  (web shows explanation, not a fake switch).
- Existing production baseline (schema v23, Android versionCode 1656 at
  release 0.38.0; see repository baseline docs) must not be altered by this
  prototype. Implementation would be an additive production change with its own
  tests, privacy review and physical-device acceptance.
- No new permission is required for component enabling; `PackageManager.
  setComponentEnabledSetting` is normal app API. No storage/network permission is
  added by this feature.

## 2. Recommended Android implementation

### 2.1 Adaptive icon assets

For each of the nine icons create an adaptive icon XML under
`res/mipmap-anydpi-v26/ic_launcher_<id>.xml`:

```xml
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@drawable/ic_launcher_<id>_background"/>
  <foreground android:drawable="@drawable/ic_launcher_<id>_foreground"/>
  <monochrome android:drawable="@drawable/ic_launcher_<id>_monochrome"/>
</adaptive-icon>
```

- Canvas **108×108 dp**; adaptive safe zone **66×66 dp** centred (some launchers
  mask tighter); keep brand mark inside the 66dp safe zone with adequate optical
  margin. Prototype/Vision preview uses 108 coordinates with 72-unit safe zone.
- Foreground layer: vector drawable with transparent background, vector paths
  only or WebP at required densities (prefer vector for crispness/size).
- Background layer: solid colour or vector gradient/shape; no text, no
  photographic/remote assets, no copyrighted third-party marks.
- Monochrome layer: single-colour vector (white/alpha) designed for Android 13+
  themed icons; launcher tints it. No gradients or detail that disappears at
  16–24dp. XML `<monochrome>` is ignored on older versions (safe fallback to
  colour icon).
- Legacy round/fallback variants: provide `roundIcon` and raster
  `mipmap-mdpi..xxxhdpi` PNG fallbacks for launchers/OS versions without adaptive
  icon support. Also set a default `ic_launcher` alias to Original so API <26
  and any component fallback always resolve.
- Store **nine** icon resources even if a future release chooses fewer in UI;
  resource cost is small (~few KB vector each + small PNG fallbacks).

### 2.2 Activity aliases and switching

Single real activity `MainActivity` (or current launcher activity) remains the
only task root. Add aliases in the manifest only when implementing:

```xml
<activity-alias
    android:name=".LauncherOriginal"
    android:targetActivity=".MainActivity"
    android:enabled="true"
    android:exported="true"
    android:icon="@mipmap/ic_launcher_original"
    android:roundIcon="@mipmap/ic_launcher_original_round">
  <intent-filter>
    <action android:name="android.intent.action.MAIN"/>
    <category android:name="android.intent.category.LAUNCHER"/>
  </intent-filter>
</activity-alias>
<!-- one alias per icon; non-Original aliases android:enabled="false" -->
```

Important manifest rules:

- **Exactly one** alias has `LAUNCHER` intent-filter enabled at any time. The
  base `MainActivity` should not also expose a `LAUNCHER` filter (or it becomes
  an extra duplicate launcher entry); it remains exported only for internal/
  deep-link intents as currently configured. Moving existing external
  intent-filters off the base activity onto aliases risks duplicate entries and
  deep-link breakage — **keep all non-launcher intent filters, deep links,
  shortcuts, share targets and exported contracts on `MainActivity` (or existing
  components) unchanged**.
- Aliases must reach the same `targetActivity` task; launch mode/task affinity
  must remain unchanged so switching does not fork a second task/state.
- `PackageManager.setComponentEnabledSetting(componentName, newState,
  PackageManager.DONT_KILL_APP)` toggles components. Use `COMPONENT_ENABLED_STATE
  _ENABLED` for target alias and `COMPONENT_ENABLED_STATE_DISABLED` for the old
  alias. Avoid `DEFAULT` for non-original aliases unless manifest default is
  disabled; always compute desired/actual state from storage + PackageManager.
- **Order to avoid zero enabled aliases / brief disappearance:** enable the new
  alias first, then disable the old alias, then persist the selected id. If the
  process is killed between calls, on next app start (and a helper called from
  any entry point) read the stored preference and verify that alias is enabled
  and exactly one launcher alias is enabled; repair by enabling stored alias and
  disabling every other alias. Never leave all aliases disabled.
- Some launchers only refresh after a short delay or after the launcher process
  re-queries packages. It may take a few seconds for the home-screen icon to
  change; provide honest UI copy (“Your launcher may update shortly”). Do not
  force-stop or kill the process.
- `DONT_KILL_APP` avoids killing the process for the toggle, but launchers and
  some OEMs may still recreate the task or delay refresh. Therefore **never
  switch while a workout, rest timer, GPS run, or unsaved logger session is
  active**. If selection is requested during an active session, either disable
  the control with explanation or queue the request until the session is
  finished/saved and no foreground GPS/service is active. The prototype dialog
  states an active workout/GPS run is never interrupted; production must enforce
  this in code, not just copy.

### 2.3 Fallback and repair

- At app start, verify selected icon id exists and its alias is enabled; if
  invalid/missing (e.g. downgrade/upgrade from a build without that alias or
  corrupted preference), reset preference to `original`, enable Original alias,
  disable others; fall back silently to Original without data loss and surface a
  neutral toast/About note if practical.
- Android/launcher may show the previous icon or a generic Android default if a
  component is missing; the fallback manifest alias Original guarantees a
  launchable component.
- If user clears app data/uninstalls, OS launcher entries resolve from current
  manifest/component state; app data reset should reset selection to Original
  and repair components on next launch.
- On upgrade: existing installs have the old single launcher activity. Migration
  must add aliases with Original enabled and keep the previous launcher entry
  name (use the existing base activity as launcher? Duplicate risk). Safest
  upgrade path: keep existing launcher activity/alias name for Original (e.g.
  the current launcher component) and add only eight disabled aliases; then
  existing home-screen shortcuts/pinned icons continue to resolve to Original.
  Changing which component owns the existing launcher identity can remove
  existing home-screen icons/folders or create duplicates — test upgrade from
  released versionCode on physical devices before shipping.

### 2.4 Deep links, shortcuts and notifications

- **Deep links / intents**: keep all intent-filters on `MainActivity` and avoid
  duplicating them on aliases. Launcher aliases only carry MAIN/LAUNCHER and
  target `MainActivity`; internal routes/hash/deep links must continue to land
  on the same task/activity. Test cold start and warm start from deep links after
  icon switch.
- **Launcher shortcuts**: static shortcuts (`res/xml/shortcuts.xml`) reference
  activities/intents and keep their own icons. Dynamic shortcuts pinned by user
  retain old icon/resources until refreshed; do not expect automatic icon
  updates for pinned shortcuts. Test long-press shortcut, pinned shortcut, widget
  if any.
- **Notifications**: status-bar small icons are monochrome `smallIcon`
  resources, independent of launcher alias. Notification large icon/app icon
  should use a stable app brand resource or current selected icon resolver;
  changing launcher alias must not blank notifications. No notification
  scheduling change is needed. Existing local notification permission/alarm
  flows remain untouched; test rest/finish/reminder notifications during and
  after icon switch.
- **GPS / foreground service**: run tracking/foreground service notification
  continues with its own small icon; never trigger icon switch while location
  tracking is active (as above). Verify foreground service survives navigation
  and ordinary settings use, and icon switch is unavailable during active run.
- **Workout interruption**: switching activity aliases must not kill the process
  with `DONT_KILL_APP`, but launcher refresh can briefly recreate task visuals
  and OEMs may differ. Block/queue while active workout/draft/rest/GPS; ensure
  autosave/recovery protects drafts regardless.

### 2.5 Shortcuts, tables, accessibility

- Launcher icon picker UI: 9 options with icon preview, name, selected state;
  confirm dialog before change; Restore Original; mask preview is illustrative
  only (actual launcher controls mask).
- Screen-reader labels include icon name + selected state; 44dp targets; avoid
  relying on icon art alone. The web prototype's mask preview buttons are not
  needed on Android (launchers apply masks), but can stay as a preview.
- Describe result honestly: “Changes the icon on this device's home screen/app
  drawer. Launcher shortcuts or pinned icons may keep the old icon until your
  launcher refreshes. Your workout history and settings are unchanged.”

## 3. What is out of scope for Phase B.1

No manifest edits, no alias resources, no Kotlin/Java bridge changes, no WebView
JavaScript bridge changes, no store/publication/signing changes, no Android
version or package changes, no icon-switch implementation in production. The
prototype stores `appIcon` only in memory and displays SVG previews.

## 4. Physical acceptance checklist (summary)

Full device checklist in [PHYSICAL_ACCEPTANCE.md](PHYSICAL_ACCEPTANCE.md). At
minimum on Pixel 8 Pro / Android 15 (or current stable) and one older/OEM
device: fresh install default Original; switch every icon; launcher refresh
latency; reboot persistence; recents/task state; cold/warm deep links; static and
pinned shortcuts; notifications incl. rest/reminder; active GPS run blocked;
active workout blocked; upgrade from released build retains icon; storage
cleared resets; monochrome themed icon renders; no duplicate launcher entries;
invalid/corrupt preference repairs to Original; backup/restore/settings reset
behaviour; TalkBack and large font.

## 5. Risk register

| Risk | Likelihood | Impact | Mitigation / test |
|---|---|---|---|
| All aliases disabled after crash/kill during switch | Low | App disappears from launcher | Enable new before disable old; persist after; repair on every entry; unit/instrumented tests. |
| Duplicate launcher entries | Medium if base activity also has LAUNCHER | Confusing UX | Exactly one enabled alias; base activity no LAUNCHER filter; assert enabled count == 1. |
| Pinned shortcuts/old icon stale | High | Cosmetic/confusion | Honest copy; don't promise shortcut icon update; test launchers. |
| OEM launcher ignores refresh/kills task | Medium | Delayed icon or task relaunch | Don't kill app; test Pixel + OEM; block during sessions; wait + user hint. |
| Upgrade removes existing home-screen icon | Medium | User loses shortcut | Keep Original component identity through upgrade; test real upgrade from released versionCode. |
| Deep links duplicated/wrong task | Low if filters stay on base | Broken open flow | Keep non-launcher intent filters only on MainActivity; test cold/warm. |
| Notifications blank after switch | Low | Missing alerts | Use stable notification resources; test rest/reminder/finish. |
| GPS/workout interrupted | Low if enforced | Lost session | Block/queue switch while active/draft/rest/GPS; rely on autosave too. |
| Icon mismatch with season/accent expectation | Low | Confusion | Selection is manual/independent; never auto-change; copy explains. |
| Resource bloat | Low | APK size | Vector drawables + limited raster fallbacks; measure release size. |
| Copyright/brand | Low | Legal | Original artwork only; no third-party marks; record licence/provenance. |

## 6. Delivery estimate and test plan (for future approval)

- Assets: 9 adaptive foreground/background/monochrome vector pairs + fallback
  PNGs; size budget target <250KB total compressed (measure in release).
- Code: alias state manager, preference validation/repair, switch guard for
  active session/GPS, settings screen UI, fallback/error toasts, tests
  (instrumented state repair, component enabled state, preference round-trip,
  upgrade migration, blocked-during-session logic).
- Verification: unit tests + instrumented tests + physical checklist; no
  production manifest changes until the owner approves this scope.
