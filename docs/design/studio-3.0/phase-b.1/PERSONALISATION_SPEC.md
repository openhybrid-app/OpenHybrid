# Studio 3.0 Phase B.1 — Appearance & Personalisation specification

Prototype only: `prototype/studio3/js/performance-theme.js`,
`performance-personalisation-data.js`, `performance-personalisation.js`.
No production preference key, schema migration or network call is added.

## 1. Navigation and screen set

Prototype entry: **Settings → Appearance & Personalisation** (`screen=appearance`).

Four new prototype screens (bringing the prototype to 27):

1. **Appearance & Personalisation** — live preview, appearance mode, surface
   style, accent grid, recent custom colours, links and reset.
2. **Customise Home** — readiness display mode, preferred performance metrics,
   optional section reorder/hide, restore recommended defaults, preview Home.
3. **App icon** — nine original icons, launcher mask previews, monochrome themed
   icon preview, confirm/cancel, restore Original.
4. **Seasonal themes** — activation, theme selection, preview, accent override,
   intensity, animations, show during workouts, optional Birthday, restore.

Proposed production destinations (not in production registry/count; see
DESTINATION_REGISTER.md): `settings/appearance`,
`settings/appearance/home`, `settings/appearance/icons`,
`settings/appearance/seasons`, plus optional custom-colour and icon-confirm
sheets. Existing `settings/personalisation` and settings leaves remain.

## 2. Appearance preferences

Prototype shape (in memory):

```
prefs.appearance = {
  mode: 'system' | 'light' | 'dark' | 'black',   // default: 'system'
  accent: 'teal' | 'blue' | 'violet' | 'sunset' | 'crimson' | 'forest' |
          'rose' | 'amber' | 'ice' | 'indigo' | 'lime' | 'mono' | 'custom',
  customHex: '' | '#rrggbb',
  surfaceStyle: 'neutral' | 'tinted',
  recent: ['#rrggbb', ...]                        // max 8, newest first
}
```

- **Default for a new install:** Follow system; accent Teal; neutral surfaces;
  no custom colour; no seasonal theme; Original app icon.
- **Follow system** resolves light/dark from the OS/browser
  `prefers-color-scheme` and records the raw preference as `system` on the app
  root (`data-appearance-mode="system"`), while `data-theme` is the resolved
  `light`/`dark`.
- **Light**, **Dark** and **AMOLED black** (`black`) are explicit overrides.
  AMOLED uses true black `#000000` page background with separated panel
  surfaces; cards/dialogs use deeper shadows.
- **Surface style:** neutral surfaces use the base charcoal/paper palette;
  tinted surfaces mix 3–8% of the chosen accent into backgrounds/panels/lines
  (neutral-safe) while keeping text readable via derivation.
- Stored chosen colour is preserved separately from derived rendered tokens. The
  live preview footnote displays original choice, derived action and derived
  accent text values.

## 3. Accent palette

12 named accents: Teal `#3dd6b4` (default), Performance Blue `#4da3ff`, Violet
`#8b6cf6`, Sunset Orange `#f07a3f`, Crimson `#e03d52`, Forest Green `#2e9e67`,
Rose `#e5679b`, Amber `#e2a12e`, Ice Blue `#63c6e8`, Indigo `#5b6cf0`, Lime
`#9dcc43`, Monochrome `#8a9290`. Custom is the 13th swatch (conic ring).

### Custom colour sheet

- Opens from the Custom swatch, `Custom…` link, or a recent chip.
- Inputs: native colour picker (`input[type=color]`, synced to HEX) and HEX text
  field accepting 3- or 6-digit HEX with optional `#`.
- Live preview updates on valid input; invalid input shows an inline error
  (`#pf-custom-hex-error`) and disables Apply.
- Recent custom colours are stored as valid 6-digit HEX, newest first, capped at
  8; recent chips reload the value into the sheet.
- Footer actions: `Reset to Teal`, `Cancel` (dismisses with no change), `Apply
  colour` (enabled only for valid HEX). Applying sets accent to `custom`, stores
  the normalized HEX and recent entry, closes the sheet and redraws. Reset
  returns to Teal; Reset appearance defaults restores system/Teal/neutral/empty
  recent.
- Accessibility: 44px targets, visible focus, invalid error text and disabled
  Apply are programmatic, sheet closable with Escape/Close/Cancel.

## 4. Central token derivation (`PF.derivePalette`)

For any valid RGB accent + resolved mode + surface style, derive semantic tokens
rather than applying the raw colour directly to text/action backgrounds:

1. Build base surfaces for mode (light/dark/black) and neutral/tinted style,
   mixing accent at bounded percentages for tinted.
2. Derive accent text (`--pf-accent`) from the chosen colour preserving hue/
   saturation and adjusting lightness until ≥4.6:1 against bg, panel and
   panel-2.
3. Derive primary action background (`--pf-action`): search saturated HSL
   lightness variants first (preserving hue); require ≥3.05:1 against page/panel
   surfaces and choose white or dark ink with ≥4.65:1 contrast. Only fall back
   to reduced saturation if no saturated variant qualifies. Choose hover/pressed
   = action blended ±10%/18% toward contrasting ink/black.
4. Derive readable `--pf-ink` (≥8:1 target), `--pf-muted` (≥4.8:1),
   `--pf-faint` (≥4.55:1) against bg/panel/panel-2, preferring the mode's text
   direction (dark ink on light; light ink on dark) when lightness must move.
5. Derive `--pf-focus`, `--pf-accent-strong`, soft accent backgrounds from action
   RGB with capped alpha, chart area, panel gradient, shadows, and semantic
   success/warning/record/danger/discipline tokens appropriate to the mode.
6. Apply tokens as inline CSS custom properties on the app root so every
   component consumes the same source of truth. The original chosen colour is
   kept in preferences and metadata (`ui.palette.meta.original`).

Contrast verification: source token pairs checked at 4.5:1 for 8 extreme custom
colours × 3 modes × 2 surface styles (ink/bg, ink/panel, ink/panel-2, muted/
panel, muted/panel-2, faint/panel-2, action-ink/action, accent/bg, accent/panel,
accent/panel-2) and action background ≥3:1 against surfaces. Rendered DOM check
on the Appearance screen for 9 extreme colours × 3 modes × 2 surfaces at 3:1 for
any visible text node (disabled controls excluded). See VERIFICATION.md for
exact method and limits.

## 5. Home customisation

`prefs.home` shape:

```
{
  readinessMode: 'auto' | 'compact' | 'expanded',   // default auto
  metrics: ['volume','sessions','running','load'],  // 1–4 metric ids
  sections: ['week','coaching','recovery','performance','recent'], // order
  hidden: []                                         // optional hidden ids
}
```

- **Readiness**: Auto = compact on phones (<760px container) and expanded on
  larger screens; Compact always shows score/status/interpretation only;
  Expanded also shows the 4 supporting metrics. Detailed recovery remains
  available via Recovery screen/detail link.
- **Protected content**: Today’s workout and active-session recovery are always
  shown near the top and cannot be hidden/reordered; the UI displays a protected
  notice with lock icon.
- **Performance metrics**: choose up to 4 of 6 metrics (Strength volume,
  Sessions, Running, Training load, Average readiness, Bodyweight); at least 1
  must remain. Caps produce explanatory toast and keep selection valid.
- **Optional sections**: week, coaching, recovery details, performance, recent
  activity. Reorder with Up/Down icon buttons (44px, accessible labels, disabled
  at ends) — no drag-only interaction. Show/hide with labelled switches;
  hidden sections disappear from Home. Restore recommended defaults resets to
  auto readiness, default four metrics and default order/visibility.
- Preview Home link navigates immediately; changes are session-scoped in the
  prototype and must become validated additive production preferences.

## 6. App icon selection

See [ANDROID_ICON_FEASIBILITY.md](ANDROID_ICON_FEASIBILITY.md) for production
feasibility. Prototype behaviour:

- Nine original icons: Original, Studio, Midnight, Arctic, Signature Teal,
  Performance Blue, Stealth, Christmas, Halloween. Each has original SVG layers
  (foreground/background mark), generated locally in
  `performance-personalisation-data.js`.
- Launcher mask preview buttons: Circle, Squircle, Rounded square, Square;
  previews crop safe-zone artwork with CSS radii/overflow so the adaptive safe
  zone is visible. Monochrome panel shows the single-colour layer over a tinted
  frame.
- Selecting a different icon opens a confirmation dialog explaining device-only
  change, possible launcher/shortcut/pinned icon lag and no interruption to an
  active workout/GPS run. Confirm sets `prefs.appIcon`; Cancel keeps current.
  Restore Original asks confirmation and resets to `original`.
- Independence: icon selection is not tied to accent, appearance mode or
  seasonal theme, and seasons/accent changes never auto-change the launcher
  icon. Device-local in production; web/PWA browsers cannot programmatically
  change home-screen icons.

## 7. Persistence and accessibility requirements for production

- Additive preference namespace with validation on load, defaults on missing/
  invalid values, backup/restore/export/import round-trip and migration tests
  (production schema v23 is untouched in this phase).
- No network, account, analytics or colour service. Recent colours and choices
  stay on device; launcher icon stored on Android device/preferences and
  reflected in component alias state (see feasibility doc).
- All controls keyboard reachable, 44px targets, accessible names/pressed/checked
  states, focus return after dialogs/sheets, contrast token guarantees, 200%
  text reflow on covered screens, reduced-motion compliance, Light and Dark
  works, AMOLED contrast checked via tokens.
- Invalid input never mutates current preferences; Cancel/Escape never applies;
  Reset is explicit.
