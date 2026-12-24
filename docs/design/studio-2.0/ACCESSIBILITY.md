# Studio 2.0 — accessibility (WCAG 2.2 AA target)

Studio 2.0 keeps the existing DOM semantics and improves readability, target
sizes, focus visibility and responsive reflow. No accessibility overlay,
synthetic screen-reader only "fix", automatic device permission or new service
was added.

## 1. Perceivable

| Criterion | Evidence / implementation |
|---|---|
| Contrast (1.4.3, 1.4.11) | All Studio 2.0 colour declarations use existing semantic tokens (`--text`, `--text-2`, `--accent-text`, `--action-fill`/`--action-ink`, `--danger-*`, `--success-*`, chart roles) over token surfaces; no new raw colour literals. `rgb`/legacy theme literals are unchanged (`theme-literal-check` ratchet 1,309, no file above ceiling). `npm run contrast:audit` is run on the final candidate and recorded in `evidence/contrast-audit.txt`. Focus ring uses `--focus-ring` plus offset; input focus adds accent border + shadow. Charts/text use labels and values rather than colour alone. |
| Reflow (1.4.10) | Responsive matrix verifies 320×568 through 3440×1440 and 125/150/200% zoom effective widths; no page horizontal overflow; intentional week/day rails scroll internally with edge masks and 44px cells. 200% text checked at 390px CSS width on Home, active workout, Library detail, History detail and Settings. |
| Text spacing / resize | Typography rules use relative `rem`/`em`/`clamp()` sizes, no fixed-height text clipping on titles/rows; wrapping (`overflow-wrap:anywhere` / `text-wrap:pretty`) on long labels; `text-size-adjust:100%`; no user-scalable=no restriction added. Existing viewport meta reviewed by tests. |
| Non-text content | Icon-only buttons have explicit `aria-label` (close, edit, settings, pause/resume, favourite, info, done); decorative SVG/icon spans are `aria-hidden="true"`; labels describe the destructive/action target. |
| Media / motion | `prefers-reduced-motion: reduce` sets animation/transition durations to 0.01ms, disables smooth scroll and shell transitions; no flashing/auto-playing content; chart data can be shown as text via existing "Show chart data". |

## 2. Operable

| Criterion | Evidence / implementation |
|---|---|
| Keyboard (2.1.1, 2.1.2, 2.4.3, 2.4.7) | Native controls; visible `:focus-visible` 2px outline with offset on buttons/links/inputs/summaries; inputs get accent border + focus shadow. No keyboard trap; modal stack traps focus intentionally inside top dialog and restores on close; History/list detail restores originating row; Tab order follows visible order. |
| Touch target (2.5.8 / owner 44×44 standard) | `--s2-control-sm:44px`, `--s2-control:48px`; primary actions 50–52px; sheet/menu/summary rows 44–72px; icon controls 44×44; workout inputs raised to ≥44px. Responsive gallery reports 0 small HTML interactive targets on the audited surfaces (the anatomy SVG region map is a supplementary pointer shortcut with an adjacent ≥44px muscle-region button alternative; see COMPONENTS.md §3). |
| Pointer gestures / alternatives | No path-based or multi-point gesture required; programme builder drag handles are supplementary — explicit action buttons/menus provide move/swap/copy/remove; horizontal rails are scrollable and keyboard-accessible with visible controls. |
| Timing / pause / stop | Rest timer has explicit pause/resume (SVG icon + aria-pressed + status text), skip/+30/−30 and dismiss; workout pause opens a dedicated panel with Resume primary; auto-dismiss toasts also offer Undo where existing; no new timed content without control. |
| Navigation / history | Four primary destinations; desktop sidebar exposes sections and active state (`aria-current="page"`); Settings category rail mirrors routes; Back/Escape/backdrop paths exist for sheets/dialogs; native Back and History Back stay aligned (modal stack + navigation history). |
| Consistent help / location | Settings secondary link Help & support reaches About; section titles/breadcrumb-style back labels identify current screen; selected navigation/tab/day/chart controls expose `aria-current`/`aria-pressed`/`.is-active` + visible fill/tint. |

## 3. Understandable

| Criterion | Evidence / implementation |
|---|---|
| Labels / instructions | Inputs retain labels/field hints; onboarding distinguishes required name, sex hint and error alerts; sheets name their title via `aria-labelledby`; buttons name outcomes (e.g. “Delete workout”, “Close filters”, “Resume rest timer”). |
| Error identification / recovery | Existing inline error/alerts (`role=alert`, `aria-describedby`) and toasts carry text; destructive actions use confirmation with explicit cancel; delete flows keep Undo; storage/backup failures remain honest (no simulated success). Studio 2.0 uses danger tokens + explicit labels, not colour alone. |
| Consistent identification | One icon family for chrome/control glyphs (pause/play/close/share/edit/gear/stop/watch etc.). Emoji controls replaced; remaining emoji are content/category/achievement labels, not controls. |
| Language / reading | Material titles use heading hierarchy (+`h1` by screen), editorial measure limits prose width on desktop, tabular numerals for metrics and timers, left-to-right layout; existing `lang="en"` retained. |

## 4. Robust

| Criterion | Evidence / implementation |
|---|---|
| Semantics / ARIA | Buttons are `<button type="button">` when non-submit; dialogs have `role="dialog"` + `aria-modal` managed by modal stack; status regions use `role=status`/`aria-live`; `inert` + `aria-hidden` restore on close; no duplicate IDs added (History master pane renders row buttons without input IDs). |
| Status messages | Existing live regions preserved (History announcer, network/offline indicator, rest timer status, GPS signal, summaries, toast system); offline indicator has visible text + status role. |
| Data-safety / state | Studio 2.0 adds zero stored fields; sidebar collapse ephemeral; history master-detail uses existing filtered rows; library desktop master display is presentation-only; no state resets on resize/rotation. Existing backup/import/Undo and mandatory unresolved-sex gate behaviour unchanged. Tests confirm 0 data-schema changes. |
| Assistive tech for complex visuals | Interactive charts retain accessible labels/table/data disclosure and keyboard arrow inspection; anatomy figures are labelled and keyboard operable; exercise/whats-new text has accessible names; no images of text for required controls. |

## 5. Accessibility check results

- `npm run verify`: includes accessibility unit tests, destination/action
  registry checks, precache/build-id guards and smoke checks.
- `npm run browser:verify`: 91 real-Chromium checks include touch targets,
  reduced-motion/theme, 320px/200% reflow, mandatory sex gate, modal focus
  return, History/list/detail focus, explicit labels and no page errors.
- `npm run contrast:audit`, `npm run tap:map -- --required` and the Studio 2.0
  responsive matrix results are recorded in [VERIFICATION.md](VERIFICATION.md)
  and `evidence/`.
- Manual visual inspection of before/after screenshots is recorded in
  [README.md](README.md) and `screenshots/README.md`.

## 6. Known limitations / human gates

- **Anatomy SVG region hit areas:** individual anatomical shapes vary in size
  and are below 44×44px on the body figure. They are supplementary pointer
  shortcuts (`role=button tabindex=0` with keyboard handlers) alongside the
  adjacent ≥44px muscle-region button list, and are flagged here rather than
  claimed as 44px targets. The Progress body heatmap keeps its licensed/existing
  behavior and accessible data controls.
- **Real Android / Garmin hardware behavior** (sensor permissions, background
  GPS/alarms, Health Connect, Android WebView typography/font scaling, physical
  device acceptance) is device-dependent and was not executed in this
  environment; no claim is made that it was.
- **Signed Android APK** could not be produced: no signing credentials/keystore
  are configured in the environment and `android/local.properties` contains
  only `sdk.dir`. Publication, store listing and production deployment remain
  owner-controlled gates.
- Browser verification is run in real Chromium (Playwright/Chromium); WebKit/
  Firefox physical-device parity is not claimed where unavailable.
