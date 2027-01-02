# openHybrid design system — Studio

*Implementation specification, 2026-12-05. Studio was selected by maintainers and
shipped in PR #465. UX3 extends it to the workout receipt and removes the old
exercise photos. This is not a proposal for another visual refresh.*

## 1. Visual contract and source ownership

Studio is a warm, editorial training log: paper in light, charcoal in dark,
large decisive headings, compact factual rows, restrained teal accents and
calm navigation. Sources of truth, in actual stylesheet load order:

| Owner | Use it for |
| --- | --- |
| `css/styles.css` | Layout, shared classes, spacing/type scale, existing overlays, set rows, Home, History and global ergonomics. |
| `css/programs.css`, `css/analytics.css`, `css/progress.css`, `css/settings.css`, `css/recovery.css`, `css/hybrid-score.css` | Feature geometry and existing component classes. Change the owning stylesheet instead of cloning selectors. |
| `css/tokens.css` | Semantic colour, radius, elevation, font and personality (loaded after feature sheets). |
| `js/theme/tokens.js` | Same resolved colour values for runtime/Canvas; synchronises CSS properties and theme-colour via `theme:changed`. |
| `css/brand-consistency.css` (last) | Studio's shared appearance; overrides old visual treatments only, not state or navigation. Inspect the *computed* result, not the older rules alone. |
| `js/ui/icons.js` | One inline SVG stroke icon set (`icon(name, {size})`, `iconNode`, `data-icon`/`paintIcons`). |

Do not add a design library, new palette, downloaded font, decorative background
gradient, glass/glow treatments, emoji chrome, oversized card covers or a second
component for the same job. Use the existing border/radius/spacing variables.
Preference identifiers are stable: dark `midnight` is labelled **Studio**, not a
new stored id. `slate`, `forest`, `ember`, and Light also exist. **Studio 3.0
(reconciled 2 January 2027 per owner decision D19):** the shipped Appearance
surface (`js/theme/tokens.studio3.js`, `js/studio3/*`, `settings.studio3`) does
provide 12 curated accents plus a validated custom hex colour, neutral/tinted
surfaces, Light/Dark/System/AMOLED modes, optional seasonal themes and
launcher-icon selection. Those are the single approved accent/personalisation
owner; do not add a second palette/theme store or roll back Studio 3.0. 0.43.0
personalisation extends this owner (density, local backgrounds, dashboard
presets per the M0 design package), with contrast derivation and Studio tokens
staying authoritative. Old proposals in Historical UI refresh notes are not
source for new settings. **M1 personalisation (implemented):** compact density (`html[data-density]`), bounded local Home backgrounds behind a theme-aware scrim (`--s3-bg-scrim`, panel surface 78–92%), and layout-only dashboard presets/card sizes build on those same tokens — no second palette or theme owner.

## 2. Colour (resolved values; use tokens in implementation)

| Semantic token | Studio / dark | Light | Meaning |
| --- | --- | --- | --- |
| `--bg` | `#151614` | `#F8F7F3` | Canvas and navigation, not a card |
| `--surface-1` | `#20231F` | `#FFFFFF` | Real grouped surface/card |
| `--surface-2` | `#282C26` | `#EEEFE8` | Subtle raised or selected region |
| `--surface-3` | `#323730` | `#E6E8DF` | Input/stronger raised region |
| `--divider` | `rgba(255,255,255,.08)` | `rgba(34,37,35,.12)` | Quiet row and tab-bar rule |
| `--border-strong` | `rgba(255,255,255,.14)` | `rgba(34,37,35,.18)` | Strong boundary/focus context |
| `--text` | `#F3F2ED` | `#222523` | Primary title, set and metric |
| `--text-2` | `#ACB0A8` | `#5F655E` | Supporting copy, labels |
| `--text-3` | `#A0A79D` | `#535B53` | Tertiary metadata (not disabled-only) |
| `--text-inverse` | `#10291F` | `#FFFFFF` | Ink on the accent where appropriate |
| `--accent` | `#9FE4CF` | `#087465` | Selected state, chart highlight |
| `--accent-pressed` | `#77C8AE` | `#065D51` | Pressed/strong accent |
| `--accent-text` | `#9FE4CF` | `#065D51` | Quiet accent text/links on canvas |
| `--accent-subtle` | `rgba(159,228,207,.12)` | `rgba(8,116,101,.12)` | Restrained highlight |
| `--on-accent` | `#10291F` | `#FFFFFF` | Text on `--accent` |
| `--action-fill` | `#0C7E6D` | `#087465` | Primary button background (not always `--accent`) |
| `--action-ink` | `#FFFFFF` | `#FFFFFF` | Primary button text, paired with its fill |
| `--focus-ring` | `#9FE4CF` | `#087465` | Accessible focus indicator |
| `--overlay-scrim` | `rgba(21,22,20,.76)` | `rgba(34,37,35,.38)` | Modal scrim |

Status colours and their text-on-tint variants are distinct from the primary
action. Use the `*-subtle` backdrop and the corresponding `*-text` colour for
labels; light-mode base hues alone do **not** always meet contrast on their tint.

| Status | Dark base / text | Light base / text | Use only for |
| --- | --- | --- | --- |
| `--success` / `--success-text` | `#34D399` / `#34D399` | `#047857` / `#065F46` | Successful completion, earned improvement |
| `--warning` / `--warning-text` | `#FBBF24` / `#FBBF24` | `#B45309` / `#92400E` | Real caution or recovery concern |
| `--danger` / `--danger-text` | `#F87171` / `#FB8B8B` | `#B91C1C` / `#991B1B` | Destructive action, failure, real error |
| `--info` / `--info-text` | `#60A5FA` / `#60A5FA` | `#1D4ED8` / `#1E40AF` | Informational, not generic decoration |

Alternate dark palettes keep the same status/data colour meanings. They swap
surfaces/text/accent via the existing selectors and JS maps:

| `data-palette` | `--bg` | `--surface-1` | `--text` | `--accent` | `--action-ink` |
| --- | --- | --- | --- | --- | --- |
| `slate` | `#0A0F1A` | `#162033` | `#F1F5F9` | `#38BDF8` | `#04202A` |
| `forest` | `#05100B` | `#0F2319` | `#EDF7F1` | `#34D399` | `#04231A` |
| `ember` | `#120B08` | `#291B15` | `#F7F0EA` | `#FB923C` | `#2A1204` |

In these palettes `--action-fill` equals `--accent`; see `css/tokens.css` for
every override. Light ignores the remembered dark palette visually. Existing
legacy aliases like `--text-primary`, `--text-secondary`, `--bg-app`, `--bg-card`,
`--color-blue` remain for shipped components; prefer semantic names for new
rules. Never alter an alias globally to fix one screen. New component rules use
`var(...)`, not the raw hex pasted from this documentation. If tokens change,
update CSS, JS and contrast/guard evidence together.

## 3. Typography, spacing, geometry

- Platform font: both `--font-body` and `--font-heading` are `system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`. No webfont. Root default is browser 16px; body tracking `-.015em`. Use `rem` for readable labels, input values and text so accessibility scales.
- Legacy size variables in `css/styles.css`: `--text-xxs`/`--text-xs` `.75rem` (12px), `--text-sm` `.8125rem` (13px), `--text-base` `.80rem`, `--text-lg` `.85rem`, `--text-xl` `.95rem`, `--text-2xl` `1.10rem`, `--text-3xl` `1.20rem`. The variable names are historical; do not assume `text-3xl` is a display heading.
- Readable navigation/labels have a 12px baseline; list metadata/values normally 13px. Numeric fields and chart/list metrics are tabular (`font-variant-numeric: tabular-nums`). Fixed 12px bottom-nav labels and set table column captions are deliberate crowded-grid exceptions; data itself scales.

| Approved hierarchy | Current use / concrete rule |
| --- | --- |
| Wordmark | `.home-wordmark` 1.45rem, 760 weight, line 1.1, `-.07em`; secondary span 500. Wrap instead of overlapping header controls. |
| Today's display title | `.today-card__title` `clamp(1.75rem,9vw,2.25rem)`, weight 700, line 1.2, `-.04em`; title carries plan identity, not a hero image. |
| Studio finish title | `.studio-recap-head h2` 2rem, weight 800, line 1.1, `-.045em`. |
| Large data number | `.studio-recap-hero > strong` 2.6rem, line 1.08, `-.055em`, tabular; label .84rem; supporting metrics 1.25rem. |
| Section title | `.studio-recap-lifts h3` 1.05rem/750; exercise row name `1rem`/750; compact metadata `.75-.8rem`. Use semantic `h2/h3/h4` in logical order, not colour or font alone. |
| Settings detail | `.s-page__title` 1.5rem/800, collapses to 1rem when scrolled; group label .85rem/650 sentence case; row label/value as existing builder. The disabled row dims the unavailable control, not the warning explanation, which stays at full opacity. |

Spacing in `css/styles.css` is a 4px base: `--space-1..6` = 4, 8, 12, 16, 20,
24px; `--space-8` = 32px. Common use: 8px icon/text gap; 12px group/card inset;
16px main content padding; 20–24px meaningful section separation. Use the
existing utility classes (e.g. `.mt-3`, `.gap-2`, `.p-4`) where they express
the same spacing; avoid bespoke 19px/23px values without a geometry reason.

Radius: `--radius-sm` 7px, `--radius-md` 10px, `--radius-lg` 13px,
`--radius-xl` 18px, existing `--radius-2xl` 24px. Use small for compact chips,
medium for inputs/primary actions, large or XL for a real grouped card/sheet.
Existing Settings groups have 16px radius; preserve rather than normalising
every old value in an unrelated PR. Elevation tokens `--elevation-1/2/3` are
1px/3px, 4px/16px and 12px/32px shadows respectively; Studio removes glow and
shadow from ordinary surfaces and nav. Reserve elevation for actual overlays.

**Viewport contract:** centered `.view-container` max-width 600px, normal
16px side padding, 20px top plus safe area. Bottom nav is opaque `--bg`, fixed
at `--safe-bottom`, max-width 600px, equal destinations and a 24×2px top
selection indicator. **Navigation reconciled 2 January 2027 (owner decision D1):**
New experience defaults to five items (Home, Train, History, Analytics, Plans);
the reversible four-item mode (Home, Train, Analytics, Plans with a persistent
History action) and Classic (Home, Train, Progress, Plans) remain. Do not add a
sixth/seventh permanent mobile tab for optional modules. Each tap target at least `--touch-target` = 44px (primary
48px or 51px). `--safe-top/bottom` = maximum of browser env inset and Android
`--app-safe-*` value (currently native top publisher; bottom fallback kept).
Retain env-only fallback before token where existing. Do not introduce a nested
scroller, fixed element trapped by a transformed ancestor, or disable zoom.
Use `minmax(0,1fr)`, wrap, responsive `em` container queries and disclosures;
do not truncate essential content to make it fit. Test 320×844, 390×844,
412×844, narrow landscape/keyboard as relevant, and 320/390 at 200% root text.
Appearance has Default/Large/Extra large root sizes 100/112.5/125%; the 200%
test is a stronger accessible zoom stress case (`js/ui/text-size.js`).

## 4. Existing components — choose, don't recreate

| Job | Existing component and behaviour |
| --- | --- |
| Screen/page | `.view-container`, existing back row `.subview-back-btn`, feature header. Pushed details keep title first and the actual parent; never add a nested bottom bar. |
| Primary/secondary action | Use shipped `.btn-action-block` and approved primary `--action-fill`/`--action-ink`; it is sentence case, 650 weight, medium radius and at least 48px. Quiet `.btn-ghost` or scoped text action. Filled status actions use `--text-inverse` so the ink follows the fill in every palette. Some historic `.btn-blue`/`.btn-green` classes are semantic aliases; follow actual Studio overrides. Home `.today-card__primary` 51px; receipt `.recap-done` 48px. Separate danger with explicit verb/name and confirmation; quiet Undo. |
| Data row/card | Use semantic dividers, name → value → optional metadata. Group related content in one real card only; do not nest cards or render each small metric as an independent panel. Keep text wrapped and meaningful. |
| Icons & selection | `icon()` or `data-icon` from `js/ui/icons.js`. Decorative SVG `aria-hidden`; icon-only action has text alternative; active tabs use `aria-current` and segmented buttons `aria-pressed`; never use a fake tablist. Gear means Settings, sliders Customize, scale Units. |
| Settings row/page | `js/settings/components.js`: `settingsPage`, `settingsGroup`, shared row builders, `toggleControl`, `segmentedControl`, `stepperControl`, `sliderRow`, `timeControl`, `textControl`, `selectList`, `pickerSheet`, `dangerRow`. `.s-row` min 64px, 36px icon, grid gap 12px, padding 10×14px; divider inset 62px. `.s-switch` 48px hit area enclosing 42×24px track and 18px knob; segmented 44px, stepper 48px with 64px value. Wrap wide controls below text at narrow/large sizes. `.settings-body` is the sole scroller, `.s-page__body` must grow. |
| Modal/sheet | The existing `.modal-overlay`/bottom-sheet family with managed `data-modal-root`, `data-modal-close-action`, `aria-labelledby`, `inert` while closed; `js/ui/modal-stack.js` owns Escape/Back, focus, background interactivity and return. `js/ui/confirm-modal.js`, `js/ui/action-menu.js`, `js/ui/undo-bar.js` for common flows. Close is ≥44px; use actual cancel vs commit; return focus and scroll. |
| Inputs | Label and unit adjacent; numeric keyboard via `inputmode`, preserve typed draft and focus. Show error at the relevant row, not only a transient toast. Set logger has its own five-column grid; never add a sixth for advanced options. |
| Disclosure / filters | Native `<details>/<summary>` for optional content or one `aria-expanded` button with controlled state. Keep disclosures and focused search input across repaint. Use actual result count, not a page-size count; no duplicate filter surface. |
| Toast/safety | `js/toast.js`, existing Undo bar, status and alert components; show completion when data saved, failure when not. Warnings communicate severity in text as well as colour. No confetti over the receipt, no ornamental alerts. |

## 5. Screen-by-screen implementation recipes

| Surface | Required order and reuse |
| --- | --- |
| Home | Header wordmark, gear + Customize → Today decision (status/title/meta, **one** full-width CTA) → numbered workout rows (first three initially; show all N in the same list with 44px disclosure, target and optional last-time) → contextual readiness/safety and move-day action where applicable → seven-day rail and progress/next planned → one insight, quick actions, optional hybrid/strength/endurance/body cards. Use `js/home/today-card.js`, `js/home/week-strip.js`, `js/home/week-view.js` and existing `.today-card__preview--workout` (2em/minmax/auto columns, 8px gap, 7px divider row). Never put the CTA below a wall of metrics, never omit remaining exercises entirely. No plan/rest/partial/completed state uses a different false CTA. |
| Train landing | Train heading → seven-day rail → Today real planned preview/one primary action → Choose another workout (including an empty strength session) → quiet quick starts Run/Walk/Fast only, Exercise Library and recent activity. Reuse `js/train/view-train-landing.js` and `.tl-*` styles; module-gated starts. Do not add another generic Workout quick-start. |
| Active strength | Sticky compact Volume/Sets/Time + Finish, horizontally scrollable named exercise rail and Settings gear. Exactly one expanded exercise, real target, one load focus (engine suggestion → plan starting load → previous-only if any), set table, previous disclosure, quiet **Technique & safety** below it where reviewed. Five-column `.cockpit-set-row`: 44px / 60px / minmax(0,1fr) / 54px / 44px, gap 8px (responsive clamps at narrow widths); mirrored header SET/PREVIOUS/WEIGHT/VALUE/DONE. Inputs and tick ≥44px. Done keeps focus on the checkbox, marks the next row and starts eligible rest. Apply suggestion fills eligible blanks only, never completes. No old FORM thumbnail or new demo asset. Shared `js/templates.js`, `js/workout.js`, `js/workout/exercise-focus.js`, `js/workout/set-entry.js`. |
| Finish / saved receipt | Review distinct from saved: Finish review shows performed work, optional effort/notes, one Finish and quiet Keep training, separated discard. After actual save: `js/session-recap.js` Studio heading/title/date → Summary/Breakdown (44px, selected via existing `.an-tab`) → factual hero volume/sets/distance/time → neutral same-session comparison, genuine records with previous best, completed exercises in performed order, prior and real next-time target → folded map, optional run route/splits/notes/insights → next planned day where available. `#sessionRecapScroll` sole scroller (24×20px padding); fixed `.recap-footer` with quiet History/Progress and 48px Done. No fabricated duration/load/records; no full-size map above work. Breakdown retains every completed set/optional detail. |
| History | Calendar/List/search and source filter over the same activity rows; real action opens exact record. Sticky 44px Back, title then date/provenance; quiet Repeat/Share/Edit, `•••` for Save as routine/Delete. Fold muscle map below lifts, not above. Update same record via a draft; Cancel never mutates. Distinct strength and run on same date. |
| Progress | Progress heading and quiet History/Units/info/Share/Customize actions → top-level range `30D / 3M / 1Y / All` (one model) → existing All/Strength/Endurance focus row (module gated) → period totals → `.pg-band` headline and one action, chart/table, optional detail. Bands with consistent spacing, no extra summary card for same metric. Current Studio flattens visual band chrome; `css/progress.css` owns geometry. Keep data disclosure, exact records and Back to origin/range. The Pulse/Body etc. use shared existing models, never calculate from DOM. |
| Plans | Active plan overview (phase/week/start date/next sessions) with a visual training calendar → explained recommendations → personal plans and routines → Browse all. Typographic identity (category/level, title, focus, facts) only, no cover gradients/glyphs. One week selector with day targets resolving through `liftTarget`; expand day inline. Calendar uses shared move/skip/postpone/copy sheets and Undo, 44px controls and honest planning-only labels for copies. Editor Plan → Week → Day adds week-scoped prescriptions, hybrid day fields, progression explanation and plan analytics; existing routine list/category/folder system. Secondary actions in overflow, no competing plan overview tabs. |
| Settings | Home gear `#/settings` full screen; named Back then the editorial `Settings` title; a Profile summary card at the top (avatar, name, goal/level, on-device status) opening the dedicated Profile editor; one local search with synonyms and live value previews; directory rows for Training, Connected apps and Appearance plus direct single-leaf rows for Notifications (Reminders), Data & privacy (Data & backup) and About; one quiet `Your data` panel linking to Data & backup. Compatibility category hashes remain for deep links. Reuse registry-driven pages and builders; keep 64 px rows, 36 px icon tiles, 48 px controls and the `.settings-body` sole scroller. Numeric settings/timers use direct keyboard inputs (`numberControl`, `dateControl`, `durationControl`, `timeControl`; decimal/numeric inputmode, unit label, inline role=alert error) with Enter/blur commit, Escape revert and no stepper-only controls; metric/imperial and ft/in height convert once to canonical cm/kg. Equipment uses a compact two-column selectable grid (one column narrow) with full-width validated plate/dumbbell/stack fields and units; connected provider pages state browser/native availability without dead controls. Progression is a focused Training leaf. Bottom nav hidden while route active; actual previous screen/Back restored. Search ranks literal labels above page keywords, includes provider detail pages and deduplicates Profile paths, goes to the exact leaf or setting row/anchor and restores query/focus; reset has Undo. No bottom-nav settings tab or duplicate profile route. |

Settings 4.0 directory (`js/settings/categories.js`, `js/settings/numeric.js`, `js/settings/search.js`, `js/settings/summaries.js`): the landing opens with a Profile summary card (`open-settings-profile`) above search, then directory rows **Training** (Workout, Progression, Timer alerts, Plan & schedule, Modules, Equipment), **Connected apps** (Connected services: Garmin Connect, Health Connect, activity matching, single FIT import; Data diagnostics) and **Appearance** (Look & Home, Units & language), followed by direct single-leaf rows **Notifications** → Reminders, **Data & privacy** → Data & backup and **About** → About (installed version/build, updates, diagnostics, licences and acknowledgements). Profile is a dedicated editor (hero summary, compact Current Program card, Identity, Body, Training goal and History & measures groups) instead of the athlete analytics screen. The seven category routes (`#/settings/athlete`, `training`, `connected-apps`, `notifications`, `personalisation`, `data-storage`, `app-support`) remain compatible deep-link presentation routes over the 13 canonical `SETTINGS_PAGES` leaf routes plus Profile in `js/settings/route.js`; single-leaf categories skip the redundant intermediate tap while their category routes still render. Existing leaf routes, page IDs, store paths and legacy aliases remain compatible. Equipment uses a compact selectable grid and full-width validated fields; connected pages state Android-only availability honestly without dead controls; notifications keep one grouped permission prompt and single status line. Retired `#/settings/watches` and `#/settings/ai-coach` routes redirect to Connected services and Data & privacy; they are not listed leaves. Search returns leaves, provider detail pages and visible registered settings with synonyms, category labels and truthful current-value previews; literal label matches outrank page keyword matches, duplicate Profile paths collapse, and module-hidden entries produce no result. Every registered visible setting resolves to a rendered row or an honest anchor, including Profile anchors. Legacy `#profile`/`open-profile` still redirect. The canonical delivery ledger and decisions live in `docs/IMPROVEMENT_ROADMAP.md` and `docs/ENGINEERING_CONTRACTS.md`.

## 6. Analytics, states and motion

- Charts carry data, not branding. Use `--domain-strength/endurance/recovery`
  for semantic domains and `--data-1..8` for series. Dark ordered series:
  `#4C8DF6 #34C77B #F59A3D #EF5A6F #9B7BF2 #E873B9 #2BB8B0 #8A8A8A`;
  light: `#1D4ED8 #047857 #B45309 #B91C1C #6D28D9 #BE185D #0F766E #475569`.
  Strength/endurance/recovery domain colours are dark `#7C8CFF / #FF9F5A / #34D399`
  and Light `#4338CA / #C2410C / #047857` in that order.
  Keep axis/grid subtle, comparisons labelled and units correct. Resolve from
  JS theme map for Canvas and subscribe to `theme:changed`; SVG can read CSS vars.
- `js/analytics/charts.js` is the existing chart toolbox. Example: common
  `bodyWeightChartSVG` 320×118 compact, 400×200 full (viewBox), left/right/top/bottom
  padding 34/10/12/18 or 46/14/26/30; compact 2 grid steps/full 4; same moving average
  used in Home and Progress. No second chart implementation. `siteTrendHTML`
  has range and unit text, and shows a note below two readings.
- The body map uses `--heat-0..4` as relative work, not success colours: dark
  orange rgba(255,122,26,.28/.5/.74/.96) over surface-3; light neutral `#B4C2D0`
  then `#FDBA74 #FB923C #F97316 #C2410C`. Legend Less/Some/More/Most and the
  group's real label; a readable list/text alternative. Owner is
  `js/home/session-muscles.js` → `js/home/body-heatmap.js`.
- Show data source, date/range, units, context for estimates or comparisons and
  readable data behind charts. Colour is never the only dimension. “No data” is
  not zero; first lift is baseline, historical record requires prior evidence.
  Do not display an estimate without `(est.)`/“estimated”, trend without comparable
  history, imaginary precision, or green/red judgement for an ambiguous volume delta.

| State | Implementation / expected behaviour |
| --- | --- |
| Loading | `.pg-state--loading` reserves `--pg-state-h` (180px fallback); `.pg-skeleton` title 45%×14px, row 70%×12px, chart height minus 76px. Render only during real load; preserve geometry/no scroll jump. Use existing status semantics; no spinner while local data is available. |
| Empty / insufficient | `.pg-state--empty` with short message and relevant optional action (e.g. log weigh-in); allow deep link, no fake chart, no 0 masquerading as missing. One record may be shown without a trend. New onboarding/no plan/rest are meaningful states, no arbitrary placeholder workout. |
| Error / invalid | `.pg-state--error` uses 10px radius, 12px padding and danger tint; explain what failed and safe recovery. Input error beside field, prevent invalid completion. Never discard data to recover. |
| Offline / stale | `.pg-state--offline`/`--stale` existing quiet copy; preserve local logging/reads and explicitly distinguish unavailable GPS/map/Health access from zero. Retry when appropriate, not a forced sign-in. |
| Success / destructive | A tick or saved acknowledgement follows actual successful state write. Undo restores precise identity/content. Separate destructive affordance from primary, confirm the actual record/impact. Don't over-celebrate every set or first-ever lift. |

Motion uses `--duration-fast/base/slow` = .15/.22/.35s, `--ease-out` and existing
spring as appropriate. Top-level view fades on opacity only (fixed workout timer
must stay fixed); analytics leaf subtle rise. Honor `prefers-reduced-motion` and
`html[data-reduced-motion]` from `js/ui/motion.js` (`system/reduce/full`). No
attention-seeking loops, jitter, scroll trap or animation replacing state.

## 7. Accessibility and visual acceptance

- AA 4.5:1 normal text, 3:1 large text and non-text controls; use semantic
  status text-on-tint, focus ring, label and shape as well as colour. Keyboard
  focus on shared controls, inputs, disclosures and actions is a 2px solid
  `--focus-ring` with a 2px offset (rows may inset it); pointer focus keeps the
  quiet accent border. Contrast evidence comes from
  `scripts/contrast-audit.mjs`, not an assumed palette.
- Touch: at least 44×44 actual measured pixels for tappable surfaces, also
  keyboard-accessible; earlier geometric exceptions are existing documented
  debt, not permission for another small target. Test real taps and scroll.
- No clipped labels or values at 320px / 200%, no overlapping controls or
  sticky bands obscuring inputs, keyboard or safe area. Keep settings search
  focused during filtering and sheet focus/Back returns. Test disabled modules,
  light plus dark/alternate palettes if changed, explicit reduced motion.
- Screenshots: use synthetic athlete only in an isolated context. Capture
  real before/after for a changed screen at 390 width, 320, 200%, light/dark,
  populated and relevant empty/error state. Inspect each image at delivery;
  use measured layout/tap checks too. Never label unrendered proposals as shipped.

## 8. Approved visual references (actual app, not mockups)

All images below are repository-local actual Chromium captures backed by
fictional test data, not the real user's training. `docs/screenshots/` also contains
older UX1/UX2/before images; do not use those to reintroduce the retired photo
thumbnail or old floating navigation. The Studio screenshots dated Dec 4 show
the selected direction; UX3 captures dated Dec 5 supersede the affected flows.

| Screen | Light reference | Dark reference | What to copy |
| --- | --- | --- | --- |
| Home | [Light](docs/screenshots/readme/home-light.png) | [Dark](docs/screenshots/readme/home-dark.png) | Heading/CTA, quiet composition |
| Active workout | [Light](docs/screenshots/readme/workout-rest-light.png) | [Dark](docs/screenshots/readme/workout-dark.png) | Compact sticky band, live five-column logger |
| Record detail | [Light](docs/screenshots/readme/history-light.png) | [Dark](docs/screenshots/readme/activity-strength-dark.png) | Clear saved record, quiet footer |
| Progress | [Light](docs/screenshots/readme/exercise-analytics-light.png) | [Dark](docs/screenshots/readme/progress-dark.png) | Range and rows |
| Plans | [Light](docs/screenshots/readme/plans-light.png) | [Dark](docs/screenshots/readme/plans-dark.png) | Typographic plan identities |
| Recovery / load | [Light](docs/screenshots/readme/running-analytics-light.png) | [Dark](docs/screenshots/readme/recovery-dark.png) | Evidence-led recovery and training load |

Screenshots use a fictional athlete and synthetic data; the full gallery is in [docs/screenshots/readme/README.md](docs/screenshots/readme/README.md).
Relevant tests: `home-today-browser-check.mjs`,
`ux-active-workout-browser-check.mjs`, `finish-review-browser-check.mjs`,
`progress-hub-browser-check.mjs`, `settings-components-browser-check.mjs`,
`touch-target-browser-check.mjs`, `core-ergonomics-check.mjs`,
`safe-area-browser-check.mjs`, `theme-visibility-browser-check.mjs` and
`contrast-audit.mjs` (in `scripts/`).
