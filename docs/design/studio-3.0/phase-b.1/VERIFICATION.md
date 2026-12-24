# Studio 3.0 Phase B.1 — Verification, coverage and risk matrix

Prototype-only verification with synthetic fixture data and local assets. This
document states exactly what was run, what passed, and what was **not** tested.
It is not a claim of universal WCAG compliance, production readiness or physical
Android verification.

## 1. Commands and result

| Command | Scope | Result |
|---|---|---|
| `node scripts/studio3p1-verify.mjs` | Phase B.1 interaction, layout, contrast, seasonal, icon, Home customisation, coverage grid | **667 / 667 assertions passed**, 0 failed (closeout 2026-12-25; ~90s) |
| `node scripts/studio3p1-capture.mjs` | Curated B.1 evidence + 3-way comparison sheets | Completed; 132 PNG + 16 sheets ≈ 16.32 MB captured locally (archived, gitignored); 0 capture errors/overflow |
| `node scripts/studio3p1-register.mjs` | Expanded migration register from production registry | 129 destinations verified: 114 live (4 tabs / 5 faces / 55 screens / 50 sheets), 11 orphan, 4 alias; all required migration columns emitted |
| `node scripts/studio3-evidence-check.mjs` | Committed visual-evidence budget, exhaustive-path exclusion, gallery manifest, local markdown links | Passed: 24 images / 8.02 MiB ≤ 10 MiB; 0 generated captures tracked; 0 broken links (21 markdown files / 107 local links) |
| `node scripts/studio3-gallery.mjs` | Curated gallery regeneration/optimisation | 24 images / 8.02 MiB; manifest written |
| `node scripts/studio3-verify.mjs` | Phase A preservation checks | **98 / 98 checks passed** |
| `npm run verify` | Repo static verification (privacy, typecheck, version, build id, precache, workflow, theme guards, Node tests, smoke) | **Passed**; Node tests 4574/4574, smoke OK, privacy check passed |

The suite uses real Chromium (Playwright via `scripts/browser-runtime.mjs`) with
frozen synthetic time/data and no network assets. Capture/verify do not modify
production files or preserved baseline/Phase B evidence.

## 2. Coverage map

### 2.1 Workbench / preservation
- Phase A concept still renders when selected; Performance controls hide for
  Phase A and show for B+.
- B+ Teal/Blue present; new extra screens (Appearance & Personalisation,
  Customise Home, App icon selection, Seasonal themes), five new athlete states
  and six new logger scenarios available in workbench controls.
- Deep links parse `appearance`, `accent`, `custom`, `surface`, `season`,
  `seasonMode`, `seasonOverride`, `seasonIntensity`, `icon`, `keyboard`, `today`.
- AMOLED deep link, custom accent, tinted surface style and seasonal theme
  attributes applied; no page errors.

### 2.2 Home restructure and athlete states
- DOM order default: readiness → today → week → coaching → detailed recovery →
  performance → recent; no duplicate “Recovery & readiness” / repeated Check-in;
  old heavy readiness card absent; compact readiness hides secondary metrics on
  mobile; week calendar has 7 day tiles.
- **Start/Resume visibility geometry** (bounding box between top bar and dock,
  height ≥44): 8 action states (populated, low readiness, no wearable,
  incomplete programme, rest, completed, empty, active draft) × 5 phone
  viewports (**360×800, 390×844, 412×915, 430×932, 320×568**) = **40 checks, all
  passed**. Active state uses active-session card with Continue/Review.
- State behaviours: low readiness visual/lighter-session action; no wearable
  honest copy + workout still actionable; completed no duplicate Start; new
  athlete honest “Start with how you feel” and no false check-in; incomplete
  programme explicit prompt/coaching; active draft precedence; leave draft
  confirmation, Home continuation retaining logged set, discard confirmation
  clears active card.
- Desktop 1440: readiness Auto shows supporting metrics and Home grid has ≥2
  columns. Tablet 768 single-column Home by design (not two-column).
- All 11 athlete states (`populated, empty, rest, deload, missed, returning,
  active, low, nowearable, completed, incomplete`) render Home/Train/Progress/
  Plans at 390 with one h1 and no page overflow.

### 2.3 Active workout
- Log set visible within viewport at 320×568, 360×800, 390×844; compact
  previous/suggested summary present on short screens.
- Simulated keyboard at 390×500 (`is-keyboard-open`): Log set, weight input and
  reps input are in-viewport, ≥44px, hit-tested unobstructed (`elementFromPoint`),
  weight accepts decimal entry (47.5) and updates the Log detail, reps receives
  focus after weight entry; compact target visible, rail/ledger/notes hidden.
- Decimal weight 61.5 preserved; double-log detail=2 ignored (set count
  unchanged); one log increments; immediate Undo toast action restores pre-log
  set count/rows; RIR 0 recorded; repeat previous + log; edit-set sheet updates
  weight; plate calculator result visible; substitution sheet options and swap;
  exercise note saved; pause/resume banner; early finish confirmation; finish
  save returns Home with post-save Undo restoring review.
- Unilateral: initial partial left-only not counted complete (0/9); logging
  right side completes set (1/9) with independent values `32 / 18 kg`; next
  left-only partial keeps 1/9 and shows `20 / — kg`.
- Scenarios verified: long12 (12 tabs), drop flag, AMRAP/drop/warm-up scenario
  flags, assisted bodyweight, timed duration, tempo, unilateral, RPE controls,
  superset desktop rail, paused, completed, edited, focus (plus all 16 render in
  coverage grid without overflow).
- Leave draft/resume/discard; exercise notes; plate sheet; `finish` save/undo.
- **Limits:** no real Android keyboard/IME/lifecycle/process-death; autosave/
  resume/recovery are production design requirements, not durable here.

### 2.4 Progress
- Exact periods `7D, 30D, 3M, 1Y, All, Custom` present; default `30D`; period
  header labels update per period (7/30 days, 3 months, year, All).
- Primary chart card immediately visible on phone; interpretation sentence
  present; ≥4 headline metric tabs; conditioning selectable with honest
  no-data state; one active headline metric; records table; ≥4 analytics tool
  actions; empty athlete shows no-data and no invented PR; desktop supporting
  grid multi-column.
- Custom range sheet: start/end inputs and Apply update range header/toast.
- **Limits:** all values synthetic; production calculations/semantics unchanged
  and not re-derived by this prototype; conditioning empty state represented
  using selected metric where no sessions; custom range uses preview data.

### 2.5 Plans and programme editor
- Active program identity/week position; 8 week nodes rendered; at 390 no
  timeline node clipped and timeline fits; phases ≥2; week calendar rows;
  month view ≥28 cells; selected day panel; Edit programme opens editor.
- 16-week program: 16 nodes rendered, wrapper has real horizontal overflow,
  `scrollLeft` moves, every week can be scrolled into view, Earlier/Later
  controls move the scroll position and back; editor preview likewise proves
  horizontal scrolling and all weeks reachable.
- Add phase increments phase count; add week extends timeline >8; long timeline
  remains horizontally scrollable (no fixed clipping); routine list ≥3; routine
  selection; exercise rows; move exercise; picker search visible and filters;
  add exercise inserts row; sets change, effort mode RPE updates label, tempo
  change; duplicate routine; schedule seven editors; progression fields ≥4; name/
  description save returns Plans with new name; dirty discard confirm + Cancel
  stays; desktop editor two columns.
- **Limits:** prototype persists to in-memory session only; no disk migration/
  rollback; no production programme calculations; long-timeline clipping check
  ensures scrollability and explicit controls, not per-node visibility inside
  scrolled-off region; visual no-clipping at 8 weeks checked at 390 and in
  screenshots.

### 2.6 Appearance, accents, custom colours, contrast
- Modes: Follow system, Light, Dark, AMOLED black present and applied; raw
  `data-appearance-mode` recorded; Follow system default for new prefs; reset
  returns defaults.
- 12 named accents enumerated and each applied; 13 swatches total (12 + Custom);
  swatch grid responsive.
- Custom colour: sheet opens; invalid `#12zzzz` shows error and disables Apply;
  Cancel keeps previous accent; valid `#ff7f2a` live previews, applies, sets
  custom accent, stores recent; color picker synced to HEX; recent chips; reset
  to Teal; appearance reset.
- **Source token contrast:** 8 extreme colours (`#3dd6b4, #ffffff, #000000,
  #ffff00, #ff0000, #00ff00, #808080, #123456`) × 3 modes (light/dark/black) × 2
  surfaces (neutral/tinted) × 10 semantic pairs (`ink/bg`, `ink/panel`,
  `ink/panel-2`, `muted/panel`, `muted/panel-2`, `faint/panel-2`,
  `action-ink/action`, `accent/bg`, `accent/panel`, `accent/panel-2`) all
  ≥4.5:1. Action background also derived ≥3.05:1 against surfaces. Named light
  accents prefer a deeper saturated action with white ink when accessible;
  custom colours keep automatic contrasting ink.
- **Rendered DOM contrast (closeout):** the audit measures computed foreground
  and composited effective background colours. Thresholds enforced: **4.5:1 for
  ordinary text**, **3:1 for large text** (≥24px, or ≥18.66px at weight ≥700),
  and **3:1 for meaningful non-text UI components** (primary action fills,
  icon-only controls, checked switch tracks, focus ring token). Scanned:
  9 extreme colours × 3 modes × 2 surfaces = **54 Appearance states** plus
  **all 27 screens in dark and light** (default state; total 108 screen scans).
  **0 failures** in both sets. Method uses `getComputedStyle` with alpha
  compositing over ancestor layers; it is not pixel-sampled and excludes
  disabled controls, seasonal decorative layer, `.pf-sr-only` and SVG fill
  strokes. It does not cover every dialog/sheet/modal open state or seasonal
  art overlays.
- **Limits:** contrast not audited for every open dialog/sheet or seasonal
  overlay state; not run through axe/WAVE; no OS high-contrast mode test.

### 2.7 App icon picker
- 9 icons present with exact names; original SVG artwork rendered; 4 launcher
  mask buttons switch preview; monochrome themed preview present.
- Selection confirm dialog; cancel keeps current; confirm selects (hero updates);
  back returns Appearance and selection persists across navigation within
  session; changing accent in a fresh load doesn't alter icon selection;
  restore Original confirm resets; 320/390/1440 no horizontal overflow.
- **Limits:** prototype only; no Android manifest/alias/component switching; no
  real launcher/monochrome system rendering/shortcut/notification/GPS test. See
  ANDROID_ICON_FEASIBILITY.md / PHYSICAL_ACCEPTANCE.md.

### 2.8 Seasonal themes
- 5 seasons listed (Christmas, Halloween, New Year, Easter, Birthday); off by
  default (no active season/layer).
- Boundary unit checks: Christmas 1–31 Dec true, 30 Nov/1 Jan false; New Year
  1–7 Jan true, 8 Jan false; Halloween 24–31 Oct true, 23 Oct false; Easter 2026
  computus Sunday 5 Apr → Good Friday 3 Apr/Monday 6 Apr true, 2/7 Apr false;
  Birthday off when disabled and non-matching date; on only enabled + matching
  DOB; Automatic on-season / off-season; Always on forces theme; Off returns null;
  Jan 3 rollover to New Year.
- Always-on activated on Seasons screen; seasonal accent override changes
  rendered accent while `data-accent` remains chosen accent; disabling override
  restores chosen token with decor remaining; switching theme updates active
  season; festive/animations off change layer state; Active hides season by
  default; explicit Show during workouts opt-in shows seasonal decor in Active;
  Automatic off-season normal, on-season Christmas; Off injects no seasonal
  layer; Restore normal removes layer and keeps base accent.
- Preview toggles in screen; `prefers-reduced-motion: reduce` makes snow
  animation none; no seasonal layer when off.
- **Limits:** simulated `today` query param for deterministic date checks; no
  midnight timer/timezone/DST change while app stays open; Birthday deep-link sets
  birthdayEnabled true and mode on (UI preview) rather than exercising a stored
  DOB profile end-to-end (unit checks cover stored-dob match/no-match); Easter
  algorithm tested for 2026 only (computus implemented generally; future range
  not exhaustively tested); seasonal contrast tokens use same engine but
  seasonal pages not individually included in rendered contrast loop; no
  layout-shift pixel diff (structure/CSS guarantees layer absolute and
  screenshots inspected).

### 2.9 Home customisation
- Protected Today/active recovery notice; 5 optional sections; reorder buttons
  have accessible names; move down changes order and persists to Home in the
  same session; hide coaching removes card from Home; readiness Expanded shows
  metrics on mobile, Compact hides; default 4 metrics selected; adding 5th
  triggers cap toast; remove+add replaces within cap and chosen metric appears
  on Home; restore defaults resets Auto/unhidden.
- **Limits:** reorder/hide/mode/metrics persistence is in-memory session only;
  no backup/restore/migration test in prototype (production requirement);
  reorder tested with move down from first item and persistence; all movement
  combinations not individually clicked.

### 2.10 Cross-screen, responsiveness, text scaling, safety
- All **27 prototype screens** at 390×844 dark: exactly one h1, no horizontal
  page overflow, no stray overflowing element outside scroll containers.
- Light/Dark/AMOLED rendering on 10 key screens; all 11 athlete states on 4
  core screens; all 16 active scenarios; 9 key screens × 8 viewports
  (320×568, 360×800, 412×915, 430×932, 768×1024, 1024×768, 1440×900,
  1920×1080) no horizontal page overflow; 320×568 logger Log set visible ≥44px;
  320×568 Home primary action visible; desktop 1440 Plans/editor render.
- **200% root text scaling:** page root font-size set 32px vs browser default
  16px; computed h1/body text increased meaningfully (>1.15×); **all 27 screens**
  checked at 390 with no horizontal page overflow and one h1 (Home-customise and
  Icons initially overflowed and were fixed via wrapping rules). Not every
  athlete state / modal open state tested at 200%.
- **Landscape and split-screen:** **all 27 screens** at 844×390 (landscape
  phone) and 390×420 (split-screen-sized window) render without horizontal
  overflow and with one h1.
- **Automated structural accessibility:** all 27 screens (dark, 390) checked
  for duplicate IDs, missing `aria-labelledby` targets, unnamed buttons/links/
  inputs/selects/textareas/summaries, SVG `role=img` without label, images
  without `alt`, and focusable `aria-hidden` elements — 0 issues after duplicate
  icon gradient ID fix.
- Keyboard: Home primary focus + Enter opens Active; Appearance custom sheet
  focus + Enter opens, Escape closes; touch target scan on Appearance controls
  ≥40px (all key controls pass); focus return assert only partial (dialog/sheet
  open/close; full focus-return loop across all overlays not automated).
- **Not tested:** landscape rotations, split-screen/foldables, TalkBack/VoiceOver
  real screen readers, Switch Access, real touch gestures/multi-touch,
  long-press/drag, real Android native Back, battery/thermal/performance
  profiling, network-offline check (no new requests by design; no service
  worker change), print/high-contrast OS modes.

## 3. Risk-based coverage matrix

| Area | Automated browser (B.1) | Visual inspection | Physical Android (future) |
|---|---|---|---|
| Home hierarchy/states | High (11 states, 40 visibility checks, order/content) | Sheets reviewed (home/compare/states) | Needed for real readiness data/OS scaling |
| Active logger | High interactions, 16 scenarios, 320/kb geometry | Logger sheet reviewed | **Required** (IME, process death, notifications, lifecycle) |
| Progress | Medium-high period/metric/custom/empty; synthetic values | Comparison reviewed | Needs production calc parity tests |
| Plans/editor | Medium-high timeline/routines/save/discard | Comparison reviewed | Needs persistence/upgrade tests |
| Appearance/custom colour | High modes/accents/custom/derived + rendered contrast | Custom extremes/colours sheets reviewed | Needs real OS theme/colour picker/IME |
| App icon | Prototype gallery/confirm/cancel/reset | Icon gallery reviewed | **Critical — launcher/alias/upgrade/shortcut/GPS tests required** |
| Seasonal | High boundaries/modes/preview/override/workout/reduced motion | Seasonal sheet reviewed | Needs real date/timezone, reduced motion, launcher no-change check |
| Home customise | Medium-high in-session order/hide/metrics/caps/readiness | Screens in 27 overview | Needs durable prefs/backup/restore |
| Accessibility | Partial (keyboard basics, targets, 6-screen 200% text, token/DOM contrast) | Visual only | **Required** TalkBack, font scale, native Back |
| Performance | None beyond capture/verify timing | Static screenshots | **Required** cold start, jank, battery, APK size |

## 4. Untested combinations / gaps

- Every screen × every theme × every accent × every font scale × every viewport
  is not exhaustively tested; the grid samples 27 screens at 390 dark, 10 screens
  ×3 themes, 9 screens ×8 viewports, **all 27 screens at 200% text at 390**,
  **all 27 screens at landscape 844×390 and split-screen 390×420**, all 27
  screens dark+light contrast at default state, and covered action states. Combined
  extreme-custom-colour contrast remains scoped to the Appearance screen (54
  states).
- Seasonal pages themselves are not part of the 54-state rendered contrast loop;
  seasonal palettes use the same derivation engine and pass token checks only
  indirectly via engine logic (the direct token test uses custom/named colours,
  not all season accents).
- Custom colour native picker interaction is set programmatically via HEX in
  tests; actual browser/OS colour-picker UI is not driven.
- Launcher mask previews are CSS crops; no actual Android adaptive mask
  rendering in prototype.
- Double-log test dispatches `detail=2` click; not a physical double-tap timing
  race, and keyboard Enter submit path is not separately load-tested.
- Finish Undo was fixed to bind toast actions to the live rerendered UI after
  navigation; tests cover post-save Undo, but all toast-after-navigation paths
  across other screens are not exhaustively tested.
- No automated visual regression pixel baseline or accessibility scanner (axe);
  contact sheets were manually inspected but no formal perceptual diff.
- `studio3p-verify.mjs` (Phase B suite) may need updates because B.1
  intentionally changed defaults/labels (e.g. Progress 4W→30D, Home layout); its
  old assertions are preserved for history while B.1 has its own suite. No attempt
  is made to make obsolete Phase B layout assertions pass by reverting B.1.
- Production `npm run verify` and Phase A checks passed on this working tree;
  public CI (including browser shards / Android / CodeQL / Semgrep) is the
  exact-head gate reported on PR #29, not a substitute for this prototype
  suite. Phase B `studio3p-verify.mjs` was preserved but not rerun as a B.1
  gate; its Phase B layout/default assertions intentionally predate the B.1
  changes (e.g. 4W→30D Progress default, restructured Home).

## 5. Evidence verification

After PR #29 closeout, `evidence/manifest.json` records the curated B.1 review
images retained in `docs/design/studio-3.0/gallery/phase-b.1/`; the original
exhaustive manifest (132 screenshots + 16 sheets and the complete Phase A/B/B.1
tree) is preserved in the verified external archive described in
[EVIDENCE_REMEDIATION.md](EVIDENCE_REMEDIATION.md). The capture script still
regenerates exhaustive output locally into gitignored paths and had 0 capture
problems on its closeout run (132 PNG + 16 sheets ≈ 16.32 MB). Baseline and
Phase B evidence were referenced read-only during capture and were never
modified.
