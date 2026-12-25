# Studio 3.0 Phase B.1 — Seasonal themes architecture

Prototype only. Implementation:
`prototype/studio3/js/performance-personalisation-data.js` (windows, Easter
algorithm, original inline SVG art) and `performance.js` (`refreshAppearance`),
`performance-personalisation.js` (Seasons screen/actions), `performance-base.js`
(seasonal brand mark/decor layer/empty-state art).

## 1. Principles

- **Off by default.** New installs see the normal appearance; no seasonal layer
  or seasonal art is inserted while mode is `off`/preview is null/off-season.
- **Opt-in personality, not a theme takeover.** Seasonal accents are temporary
  overrides; the chosen appearance (mode, accent, custom colour, surface style,
  home layout, launcher icon) is preserved and returns when the season ends or
  is disabled.
- **No automatic launcher change.** Seasonal activation never changes the app
  icon; the app icon picker is independent.
- **No layout shift or distraction.** Decorations are absolutely positioned in a
  pointer-events-none, aria-hidden layer; brand seasonal mark is a small accent
  in existing brand mark without changing dimensions; content spacing is
  unchanged.
- **Calm during training.** By default seasonal decor is suppressed on Active
  workout, Active GPS run, focus mode, Share Studio and Onboarding. The athlete
  can explicitly enable “Show during workouts”; even then it must not cover
  controls/charts or compete with effort inputs (prototype layer is behind
  surfaces). Rest/finish/celebration art remains tasteful.
- **Reduced motion respected.** `prefers-reduced-motion: reduce` disables
  snowfall animations and transitions; static low-opacity marks remain.
- **Local, original assets.** Seasonal SVG art is inline/original, no network,
  no fonts/images/external requests, no copyrighted characters. Assets only
  render when a season is active/previewed.
- **No backend/account/payment.** Seasonal preferences are device-local.

## 2. Preference model (prototype)

```
prefs.season = {
  mode: 'off' | 'auto' | 'on',          // default 'off'
  theme: 'christmas' | 'halloween' | 'newyear' | 'easter' | 'birthday',
  accentOverride: true,                 // temporary seasonal accent vs keep chosen accent
  intensity: 'subtle' | 'festive',      // default subtle
  animations: true,                     // ignored when reduced motion
  showDuringWorkouts: false,            // default false
  birthdayEnabled: false,               // optional; requires stored DOB
  preview: null | themeId               // transient preview override; cleared on off/restore
}
```

The underlying `prefs.appearance` is never rewritten by seasonal controls.

## 3. Activation and windows

`PF.activeSeasonForDate(dateValue, prefs, profile)`:

- `mode === 'off'` → no season (preview is also cleared by screen action).
- `mode === 'on'` (Always on) → `preview || theme` regardless of date;
  previewing a different card temporarily shows that season.
- `mode === 'auto'` (Automatic) → if selected theme has a window and local date
  is inside it, return that theme; else if `birthdayEnabled` and stored profile
  `dob` matches today's month/day, return `birthday`; otherwise null (normal
  appearance). This handles year rollover (e.g. Dec 31 → Jan 1 switches from
  Christmas to New Year if selected New Year, or off-season when out of range).
- `preview` is honoured before date logic in `refreshAppearance` and never
  mutates `theme`/`mode`; exits on Stop preview, Restore normal, or mode Off.

Windows (local device calendar time via local date construction):
- **Christmas**: 1–31 December (flagship).
- **Halloween**: 24–31 October.
- **New Year**: 1–7 January.
- **Easter**: Good Friday (Easter Sunday − 2 days) through Easter Monday
  (Easter Sunday + 1 day). Easter Sunday computed with the anonymous Gregorian
  computus (`PF.easterSunday(year)`); verified 2026 = 5 April → Good Friday 3
  April, Easter Monday 6 April, with 2 April/7 April false.
- **Birthday**: optional; matches stored profile `dob` month/day only when
  `birthdayEnabled` is true; invalid/missing DOB returns false. No DOB is
  inferred or created by the season feature.

## 4. Token and visual application

In `refreshAppearance(ui)`:

1. Compute base appearance palette from chosen accent/mode/surface.
2. Resolve `seasonId` (preview or date), `seasonMeta`, and whether decor is
   allowed:
   - `decorAllowed = !!seasonId && !(workoutScreen && !showDuringWorkouts) &&
     !focusMode && screen !== 'share' && screen !== 'onboarding'`.
   - `seasonApplied = decorAllowed && accentOverride`.
3. If `seasonApplied`, derive palette from the season accent using the same
   central token engine (`derivePalette(seasonMeta.accent, resolvedMode, {
   accentId:'season', surfaceStyle })`); otherwise use base palette.
   All contrast guarantees therefore apply to seasonal accents too (monthly
   verified token/rendered checks share the engine).
4. Apply in `PF.applyPalette` inline tokens on app root; set seasonal CSS vars
   `--pf-season-secondary`, `--pf-season-secondary-soft`, `--pf-season-glow`.
5. Render metadata: app root `data-season` = active season id or empty string;
   app class includes `has-season has-season--<id>` when decor allowed; brand
   mark receives seasonal variant; `PF.seasonDeco(ui)` injects one
   `.pf-season-layer` (aria-hidden, pointer-events none) only when decor allowed.
6. UI state keeps `ui.seasonId` and `ui.seasonMeta`; `prefs.appearance` remains
   untouched; when season disabled/restored base tokens are re-applied on next
   draw and seasonal vars removed.

`PF.shell` also sets `data-surface-style`; settings/season preview uses derived
palette for a tasteful card showing chosen season accent, secondary/glow chips
and a mock CTA.

## 5. Art and decoration by season

Original local SVG assets in `performance-personalisation-data.js`:

- **Christmas (flagship)**: cranberry accent (`#a82f44`), pine green secondary,
  warm gold glow; seasonal brand mark with tree/holly-like foot; corner snowflake/
  star ornaments; optional repeated snow dots layer (subtle/festive density) with
  slow CSS `pfSnow` animation; inline empty-state illustration (tree/gifts/
  snowflakes) used where the empty state is shown; seasonal preview card; icon
  gallery includes matching Christmas app icon shortcut (manual selection only).
- **Halloween**: pumpkin orange, violet secondary, warm glow; bat/moon corner
  ornaments and subtle glyphs; empty-state art.
- **New Year**: champagne gold, cool blue secondary; stars/clock-like firework
  glitter marks; empty-state art.
- **Easter**: spring lilac, fresh green secondary, pale gold; egg/bunny/spring
  motifs as original geometry; empty-state art.
- **Birthday**: celebration rose, sky secondary, warm gold; confetti/candle-like
  motif; optional based on stored DOB.

Intensity: `subtle` default restrained opacity; `festive` slightly larger/more
ornaments and denser snow (still behind content and pointer-events none).
Animations switch controls snow animation class; reduced motion always forces
static (animation: none) via CSS media query and JS `animate` flag.

Decorative layer is `position:absolute; inset:0; z-index:0` with app `isolation:
isolate`; rail/main are relative z-index 1; no layout height changes; no text
placed inside decor; no focusable elements; `aria-hidden="true"`.

## 6. Seasonal preview and restore behaviour

- `season-theme` selection sets `prefs.season.theme`; if preview active updates
  preview theme; no automatic mode change.
- `season-preview` toggles preview of selected/current theme; toast says on/off;
  preview persists in memory across navigation until toggled/restored/off.
- `season-mode` Off clears preview; Automatic uses date; Always on forces theme.
- `season-restore` action sets mode `off`, preview `null`, retains chosen
  appearance; immediate redraw returns base tokens and removes seasonal layer.
- `season-toggle` handles accentOverride / animations / showDuringWorkouts /
  birthdayEnabled via switch.
- Seasonal controls not shown when no stored DOB for Birthday (toggle hidden);
  Birthday card still selectable in preview.

## 7. Performance and robustness

- No seasonal asset is fetched over network; all inline SVG/currentColor.
- Layer is single DOM subtree with at most ~18 snow dots at festive intensity
  and a few SVG ornaments; no canvas/RAF loops; CSS animations transform/opacity
  only; `prefers-reduced-motion` disables them.
- All controlled by local date/time (no clock skew handling/network time). If
  device date changes while app is open, activation re-evaluates on next render/
  refresh (currently draw-triggered, not a midnight timer — production could
  schedule a local date check on resume/notification; documented limitation).
- Seasonal switch is visual only; does not touch active session/draft/storage.

## 8. Production adoption notes

- Add additive preference keys with validation/defaults/migration/backup-restore
  round-trip; schema v23 untouched in Phase B.1.
- Candidate production schedule for automatic check: on app foreground/resume
  and local midnight boundary via scheduler if available, with graceful no-op if
  alarms unavailable; no network time.
- Keep art in bundled assets/local vectors to satisfy CSP/offline/no-network
  rules; audit bundle size; ensure no layout shift by measuring content boxes
  with/without decor.
- Add tests for boundary dates across leap years, Easter computus range (e.g.
  2024–2035), timezone edge cases/locale midnight, Jan 1 rollover, birthday
  Feb 29 handling policy (only matches Feb 29 in leap years unless product
  decides otherwise), stored DOB missing/invalid, no icon mutation, reduced
  motion, show-during-workout off by default, and backup/restore preserving
  season preferences.
