# Studio 3.0 — local preview (Phase A + Phase B B+ + Phase B.1)

A self-contained, offline, interactive preview of the **0.39.0 baseline**, the
three Phase A design directions, the consolidated Phase B design
(**OpenHybrid Performance — B+ Teal / B+ Blue**) and the **Phase B.1 refinement**
with Appearance & Personalisation, Customise Home, app icon picker and seasonal
themes:

- **0.39.0 baseline** — fresh captures of the released Studio 2.0 runtime
- **Concept A — Athletic Minimal** — editorial type, hairlines, vermilion action
- **Concept B — Performance Dashboard** — dense, colour-coded control room
- **Concept C — Premium Hybrid** — warm editorial craft, tonal surfaces, brass/evergreen
- **B+ Teal / B+ Blue** — one layout, two accent tokens, dark + light + AMOLED
  black from B.1, **27 screens** in B.1 (5 core + 22 extended; Phase B was 23),
  16 active-workout scenarios and 11 Home athlete states (Phase B.1), plus
  Appearance & Personalisation, Customise Home, 9-icon app picker and Seasonal
  themes

No framework, bundler or network dependency. Everything under this folder is
design-probe code, not shipped application runtime.

## Launch

From the repository root:

```bash
node prototype/studio3/serve.mjs
# open http://127.0.0.1:8080/prototype/studio3/
```

`PORT=8090` changes the port. The server serves the repo root so the workbench
can load baseline captures from `docs/design/studio-3.0/screenshots/baseline/`.
Any static server rooted at the repo works too (`python3 -m http.server 8080
--bind 127.0.0.1`).

## Workbench

- **Direction:** baseline, A, B, C, and Phase B consolidated **B+ Teal** /
  **B+ Blue**.
- **Screen:** Home, Train, Active workout, Progress, Plans; for B+ also
  **More screens…** (History, details, library, recovery, check-in, settings,
  profile, connected, backup, live run, review, share, program editor,
  onboarding, component kit, **Appearance & Personalisation**, **Customise
  Home**, **App icon**, **Seasonal themes**).
- **Theme:** Dark / Light (plus AMOLED black, Follow system and custom accent
  through appearance URL params/deep links in B.1).
- **Personalisation deep links:** `appearance=system|light|dark|black`,
  `theme=light|dark|black|system`, `accent=teal|blue|violet|sunset|crimson|
  forest|rose|amber|ice|indigo|lime|mono|custom`, `custom=%23rrggbb`,
  `surface=neutral|tinted`, `season=christmas|halloween|newyear|easter|birthday`,
  `seasonMode=off|auto|on`, `seasonOverride=0`, `seasonIntensity=subtle|festive`,
  `icon=original|studio|midnight|arctic|signature-teal|performance-blue|stealth|
  christmas|halloween`, `today=YYYY-MM-DD`.
- **Canvas size:** 320×568, 360×800, 390×844, 412×915, 430×932, 390×500
  (mobile keyboard), 768×1024, 1024×768, 1440×900, 1920×1080.
- **Performance states (B+ only):** athlete state (populated, empty, rest,
  deload, missed, returning, active, low readiness, no wearable, completed,
  incomplete programme) and active-workout scenario (normal, long, long 12,
  superset, unilateral, bodyweight, RPE, drop, AMRAP, assisted, timed, tempo,
  paused, completed, edited, focus). Keyboard simulation toggle appears on
  Active.
- **Open canvas ↗** opens the same prototype without chrome in a new tab.

Shareable embed URL format:

```
/prototype/studio3/index.html?embed=1&freeze=1&concept=performance-teal&screen=active&theme=dark&vp=390x844&athlete=populated&scenario=normal
```

- `freeze=1` stops timers for deterministic captures.
- In normal workbench mode, state is reflected in the URL hash so you can
  refresh or send the current view.

## Things to try

All directions use the same deterministic synthetic athlete (`js/data.js`):
readiness 82, today’s Upper Strength session, 1 of 10 sets already logged,
last week’s bench 80 kg × 5 × 4 and a suggested 82.5 kg × 5 @ RIR 2.

| Screen | Try |
|---|---|
| **Home** | Start workout (or Preview session in A) → Active; readiness, week strip, coach note, recent results and achievements are all composed for the objective |
| **Train** | Select a routine to update the exercise preview; try a quick start (Empty strength opens the logger, run/conditioning open honest setup preview sheets); Start routine for non-Upper routines opens a preview sheet |
| **Active workout** | Change RIR, edit weight/reps, tap **Log set / Log set 2 / Complete set 2**, watch set counts, recovery rest timer, +30s and Skip rest; switch exercise tabs; open **Coach note & cues**; log all 10 sets to reach the finish summary sheet |
| **Progress** | Switch exact periods **7D / 30D / 3M / 1Y / All / Custom**, headline metrics (Strength/Volume/Running/Recovery/Load/Bodyweight/Conditioning), custom range sheet; in B and C select **Conditioning** for an explicit empty state, then return to Strength |
| **Plans** | Toggle Week / Month; select another day; **Edit programme** opens the full editor (Programme/Schedule/Routines/Progression); long-press not needed — timeline scrolls via Earlier/Later when >8 weeks |
| **Appearance & Personalisation** | Switch Follow system/Light/Dark/AMOLED, neutral/tinted surfaces, 12 accents + custom colour sheet (invalid/apply/cancel/recent/reset), and follow rows to App icon, Seasonal themes and Customise Home |
| **Customise Home** | Change readiness Auto/Compact/Expanded, select up to 4 performance metrics, reorder/show-hide optional sections with buttons/switches, restore defaults, Preview Home |
| **App icon** | Preview 9 original icons across 4 launcher masks + monochrome, confirm/cancel selection, restore Original (prototype only — no Android manifest change) |
| **Seasonal themes** | Off by default; Automatic/Always on, preview, accent override, subtle/festive, animations, show during workouts, optional Birthday; Christmas/Halloween/New Year/Easter/Birthday scene preview |

Sheets close on Escape, backdrop click or Cancel; focus returns to the opening
control. Every prototype control is at least 44px, and all screens were
checked at 7 viewports × 2 themes, keyboard Tab focus and 200% root text at
390×844.

## Files

```
prototype/studio3/
  index.html              preview workbench shell
  serve.mjs               zero-dependency local server
  styles/
    base.css              workbench + shared overlay/toast/focus basics
    concept-a.css         Concept A design system
    concept-b.css         Concept B design system
    concept-c.css         Concept C design system
    performance.css       Phase B B+ styles
    performance-b1.css    Phase B.1 refinements + personalisation/seasonal styles
  js/
    data.js               shared synthetic athlete + trend series
    icons.js              original inline SVG icon set
    shared.js             escaping, chart/ring helpers, sheets, toast
    concept-a.js          Concept A markup, state and events
    concept-b.js          Concept B markup, state and events
    concept-c.js          Concept C markup, state and events
    performance.js        shared data/scenario bridge + controller
    performance-theme.js  central accessible accent/token engine
    performance-personalisation-data.js  palettes/icons/seasons/Home layout + SVG art
    performance-personalisation.js       Appearance/Home/Icons/Seasons screens/actions
    performance-base.js   shell/navigation/overlays/toast/primitives
    performance-screens-core.js  Home/Train/Active/Progress/Plans
    performance-screens-ext.js   Program editor/extended screens/onboarding/components
    app.js                workbench state + URL/hash sync + mount/render
```

No real athlete, health or location data is used. No network requests are made
at runtime. System font stacks are used, so no fonts are bundled or licensed
here.

## Evidence and verification

- Capture Phase B.1: `node scripts/studio3p1-capture.mjs`
- Verify Phase B.1: `node scripts/studio3p1-verify.mjs` (667 checks after closeout; synthetic/local only)
- Destination register: `node scripts/studio3p1-register.mjs`
- Phase B capture/verify (preserved): `node scripts/studio3p-capture.mjs`, `node scripts/studio3p-verify.mjs`
- Phase A capture/verify: `node scripts/studio3-capture.mjs`, `node scripts/studio3-verify.mjs` (98 checks; auto-regenerates missing baseline evidence from a clean checkout)
- Evidence preparation/gallery/checks: `node scripts/studio3-evidence-prepare.mjs`, `node scripts/studio3-gallery.mjs`, `node scripts/studio3-evidence-check.mjs` (10 MiB committed visual-evidence budget, links, exhaustive-path exclusion)
- Closeout record: [`docs/design/studio-3.0/phase-b.1/CLOSEOUT.md`](../../docs/design/studio-3.0/phase-b.1/CLOSEOUT.md)
- Report: [`docs/design/studio-3.0/phase-b.1/DELIVERY_REPORT.md`](../../docs/design/studio-3.0/phase-b.1/DELIVERY_REPORT.md) and preserved [`phase-b/DELIVERY_REPORT.md`](../../docs/design/studio-3.0/phase-b/DELIVERY_REPORT.md)
- Gallery: [`docs/design/studio-3.0/phase-b.1/GALLERY.md`](../../docs/design/studio-3.0/phase-b.1/GALLERY.md)
- Research / design systems (Phase A preserved): [`docs/design/studio-3.0/RESEARCH.md`](../../docs/design/studio-3.0/RESEARCH.md), [`CONCEPTS.md`](../../docs/design/studio-3.0/CONCEPTS.md)
