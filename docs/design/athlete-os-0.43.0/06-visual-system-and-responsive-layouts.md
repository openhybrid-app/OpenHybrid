# 06 — Visual system, responsive layouts and concept map

## 1. Studio extension rules

The M0 prototypes use the existing Studio visual language and the actual
`css/tokens.css` semantic tokens. Production implementation must consume
tokens rather than hard-coded colours; the prototype's small prototype-only
accent application table is illustrative of the shipped Studio 3.0 token model
(`js/theme/tokens.studio3.js`), not new runtime code.

| Rule | Application in 0.43.0 |
| --- | --- |
| Warm paper/charcoal canvas; one real surface per grouped area | Continue; no new gradients/glow/glass; the only photographic gradient is the bounded scrim over an athlete-supplied personal background |
| Teal primary action (`--action-fill`/`--action-ink`); derived accents adjusted for contrast | Reuse Studio 3.0 accent/token derivation; never hard-code accent text; verify ≥4.5:1 normal text / ≥3:1 large and non-text |
| Typography-led hierarchy, system font, tabular numerals | Desktop dashboards/editor use display headline + compact factual rows; no downloaded fonts; rem-based text and controls reflow at 200% |
| Flat, divider-separated sections; cards only for real grouping | Desktop grids group real panels (Today, readiness, week, Fuel, load, bodyweight); avoid nested cards/card walls; desktop food diary uses grouped flattish panels |
| Semantic domain colours | Strength/indigo, endurance/orange, conditioning/accent, recovery/green; motorised uses data colour and never human-distance styling; charts keep `--data-1..8` and text alternatives |
| Existing navigation: New five-item default Home | Train | History | Analytics | Plans, optional four-item mode, Classic four-item | Preserved (R1); module surfaces are pushed/contextual; no sixth/seventh tab |
| 44 px targets, safe areas, focus ring, reduced motion | Verified in prototype (no interactive control under 44×44 across all 399 renders/screens); production adds its own measured checks |
| No unlicensed assets | Home background is a procedural synthetic SVG fixture, explicitly labelled synthetic; launcher icon glyphs are synthetic abstract previews, not copied brand assets; production uses the project's existing/approved icon set |
| Empty/missing/estimated honesty | Dashed/`est.` labels, gaps for unlogged days, “Medium confidence”, “missing” rows, protected/unknown states — never zero for missing |

## 2. Responsive layout contract

Breakpoints are design intent; implementation should use the smallest number of
container/viewport queries that satisfy them and re-measure with real browser
geometry.

| Width | Shell and composition |
| --- | --- |
| **320–359 px** | Single column; mobile header wraps (wordmark/actions can occupy two lines); week rail reflows from 7 columns to 4+3 (or 2 rows) so each day target stays ≥44 px; quick actions 2×2; macro rows stack; subnav wraps; no document horizontal scroll; 200% text reflows all cards to one column |
| **360–389 px** | Single column; week rail still uses 4-column wrap below ~380 px when needed to preserve 44 px targets; content gutters 0.8–1 rem; fixed dock 4 tabs with wrapping labels |
| **390–430 px** | Reference phone (390×844): 7-column week rail (≥44 px targets), single-column Home/Food/Coach, 1-tap primary actions, safe areas |
| **431–767 px** | Large phone/phablet: same mobile structure, wider content; no cramped multi-column card walls; tablet routes use available width (prototype desktop routes reflow at 390–768) |
| **768–899 px tablet** | Desktop routes collapse sidebar to top bar; 2-column dashboard/cards where useful; calendar 4→2 column day grid reflow; editor stacks panels; touch targets remain 44 px; mobile-only pages remain single column |
| **900–1023 px** | Desktop shell appears: compact persistent sidebar (~200 px) + content; 12-col grid panels span 12/6; calendar/day detail stacks below; editor 3 panes compress or stack sensibly |
| **1024–1279 px** | Condensed desktop sidebar; dashboard 8/4 rows, calendar 7-col weeks + side panel; editor 3 panes |
| **1280–1599 px** | Full 1440-style dashboard (prototype reference): sidebar 240 px, 12-col grid, calendar 7-col, editor 3 panes, desktop food two-pane, coaching two-column review |
| **1600–1919 px** | Content bounded (prototype `max-width: 1680px` on main content; dashboard scales considerately; no stretched text lines/cards) |
| **1920 px** | Wide desktop capture: sidebar persistent, content bounded, readable line lengths, multi-column layout uses additional width for charts/tables rather than stretched single columns |
| **2560 px** | Ultra-wide: content remains bounded and centred inside the shell; mindful outer margins; no full-bleed stretched panels; charts/tables stay legible |

Additional validation conditions:

- **Browser zoom** 50–200% and root text 200%: no document horizontal scroll,
  no visible element clipped outside viewport (except deliberate inner
  horizontal scroll containers such as wide analytical tables with accessible
  labels), no control below 44×44 px, no overlapping sticky bands.
- **Landscape Android** (e.g. 844×390): account for safe areas, keyboard/IME
  resizing and `window.visualViewport`; cockpit inputs must not be hidden behind
  keyboard or dock; prototype layout sweep covers 390 wide but not 844×390
  visual; implementation adds Android emulator + physical checks.
- **Keyboard/large text:** focus ring visible; 200% on desktop switches grids to
  single column, hides the persistent sidebar in favour of a top-bar mobile
  brand/navigation (prototype rule) so content is never squeezed; production
  should provide a collapsible drawer/accessible primary nav in that mode.

## 3. The 16 required visual concepts and where to inspect them

Every concept has real Chromium screenshots in the indexed gallery. The
interactive prototype reproduces each screen with synthetic data.

| # | Concept | Prototype route | Primary captures | Key design decisions shown |
| --- | --- | --- | --- | --- |
| 1 | Refined personalised mobile Home | `#/home` | `01-home-mobile-*` | Today decision first; compact readiness; week rail; optional Fuel; Coach note; quick actions; weekly performance; no overcrowding |
| 2 | Home with personal photographic background | `#/home-photo` | `02-home-photo-*` | Full-bleed hero bounded to header/greeting/Today card; dim/blur/focus sliders; remove/restore; contrast statement; synthetic fixture clearly labelled |
| 3 | Desktop athlete dashboard | `#/desktop` | `03-desktop-dashboard-*` | Persistent sidebar; 12-col Studio dashboard; decision + readiness; week + Fuel; strength trend/load/bodyweight; quick actions; bounded width at 1920/2560 |
| 4 | Desktop training calendar | `#/calendar` | `04-desktop-calendar-*` | 7-day columns, modality colours, filters, day detail, month overview, planning note, drag grip + Move action (keyboard equivalent), honest planned/optional state |
| 5 | Desktop workout and programme editor | `#/editor` | `05-desktop-editor-*` | Plan → Week → Day three-pane; canonical targets/progression; draft/unsaved state; save/discard transaction; active-workout snapshot protection |
| 6 | Mobile nutrition diary | `#/food` | `06-food-mobile-*`, `06-food-*states*` | Remaining kcal/kJ, macro bars, meals, provenance, entry remove+Undo, water controls, quick actions, kcal/kJ toggle, copy day |
| 7 | Barcode and food search | `#/food-search`, `#/food-scan` | `07-food-search-*`, `07-food-scan-*` | Offline notice; source filters; recent/favourites; serving/meal picker; add-to-diary; simulated scan; manual barcode; cached match; online consent off by default |
| 8 | Recipe creation | `#/recipe` | `08-recipe-*` | Ingredient rows with grams; servings; cooked weight; live per-serving/per-100 g; raw/cooked provenance; versioned history snapshot warning; save state |
| 9 | Nutrition analytics | `#/nutrition-analytics` | `09-nutrition-analytics-*` | Observed weight with gaps + moving average; intake vs target gaps; logged-day adherence; estimate with evidence/missing/confidence/range; no auto-adjustment |
| 10 | Daily coaching | `#/coaching` | `10-coaching-*` | Primary suggestion with evidence/confidence/missing/alternatives; preview-only acceptance; dismiss; Undo; secondary notes; on-device privacy statement |
| 11 | Weekly coaching review | `#/weekly-review` | `11-weekly-review-*` | Completion/load/sleep coverage; 4-week load context; suggestions with evidence/confidence/alternatives; next week; accepted preview-only + Undo |
| 12 | Self-hosted server setup | `#/server` | `12-server-setup-*` | Optional/local-first banner; 4-step wizard; Docker Compose + Caddy examples; passkey/HTTPS rules; profile isolation; backup schedule/retention; health panel; non-routable example host |
| 13 | Device pairing and sync status | `#/sync` | `13-sync-status-*` | Connected status/last sync/pending; protected active workout; device list + revoke; sync receipt; pairing code + synthetic QR + expiry; verified backup info; disconnect keeps local data |
| 14 | Sync conflict resolution | `#/conflicts` | `14-conflict-*` | Unresolved same-field conflict with both candidates; keep desktop/Android/both; resolved + Undo; protected active workout; clock-independent explanation; no silent overwrite |
| 15 | Appearance and launcher icon settings | `#/appearance` | `15-appearance-*` | Mode, accent grid + live contrast readout, seasonal control, text size/density, background entry, adaptive launcher icon grid, device-local/storage notes, reset |
| 16 | Integrated navigation across all features | `#/navigation`, `#/history` | `16-navigation-*`, `16-history-*`, `16-home-four-item-*` | Modified Concept A (five-item default Home|Train|History|Analytics|Plans), optional four-item, Classic, History primary destination (search/filters/calendar/detail/Back), contextual Fuel/Coach, tap paths, workout-priority rule, integrated map |

Extra supporting captures: design alternatives overview, background treatment
options (full-bleed vs contained card vs top wash), desktop food diary (M2),
mobile/reflow/200% variants, light/AMOLED variants.

## 4. Personal background readability contract (M1)

- The photo is decorative background content; the informative UI remains real
  DOM text on a computed scrim.
- The scrim must guarantee ≥4.5:1 for normal text and ≥3:1 for large/control
  boundaries at the chosen dimming level for both Light and Dark (the hero uses
  a dark scrim in both themes so a photo doesn't break light-theme contrast).
- The UI shows the chosen dimming/blur/focus values and the contrast result in
  Settings; below the minimum dimming the save action is blocked or the scrim
  automatically raises until contrast passes (owner decision: recommend block
  save with explanation; no silent override of user's slider value).
- If image decoding/processing fails, the current background stays and an
  inline error explains; no partial write. Remove/Restore default uses explicit
  save/cancel; closing the editor without saving leaves prior background/state.
- Reduced motion: no parallax/zoom animation on the hero; blur/dim are static.

## 5. Chart and data-display rules

- Reuse `js/analytics/charts.js` toolbox and semantic tokens; do not add Chart.js/D3.
- Weight chart shows measured points + labelled moving average; gaps remain gaps; no smoothing across missing samples.
- Intake bars show unlogged days as visible gaps/marks, not zero-height bars; target line labelled; no green/red moral judgement.
- Every estimate carries “Est.”/“estimated”, range and confidence; every chart has accessible summary/table alternative and unit/range labels.
- The prototype implements these as inline SVG with `role="img"` + `aria-label` and legend text; production maps to shared chart helpers.

## 6. Accessibility and 200% evidence from the prototype

`scripts/athlete-os-043-prototype-check.mjs` ran 380 real Chromium renders:

- 21 routes × 10 widths (320, 360, 390, 412, 768, 1024, 1280, 1440, 1920, 2560)
  at 100% text, dark theme;
- 21 routes × 5 widths (320, 390, 768, 1024, 1440) at 200% root text;
- 21 routes × 2 widths (390, 1440) in Light and AMOLED;
- checks per render: document `scrollWidth <= clientWidth`, no visible element
  bounding box extending beyond viewport (excluding inner scroll containers),
  interactive controls ≥44×44 CSS px, zero external requests, zero page errors.

Result: **399 renders, 0 failures** (93/93 checks, including R4 clipping/truncation/SVG-text/dock-keyboard regression fixtures). This is prototype evidence only, not
production acceptance; production must run its own checks on the real shell
with the full app data.

## 7. Visual evidence limitations

- Captures are real Chromium renders of the isolated prototype built with
  synthetic data, not screenshots of a production branch.
- Current-state references in `comparison-current-vs-proposed.png` are the
  committed 0.42.1 candidate captures from the frozen PR #48 gallery, labelled
  as such; they are not a new physical-device capture.
- The home photo and all food/server/sync values are synthetic demonstration
  fixtures; no network, real server, real food data or real athlete is involved.
- Android-specific launcher icon/alias, camera barcode scanning, WebAuthn,
  notifications and server deployment must be validated later on the emulator
  and physical device/infrastructure separately (status: proposed/prototyped,
  not implemented/verified).
