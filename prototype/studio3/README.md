# Studio 3.0 — local preview (Phase A + consolidated Phase B B+)

A self-contained, offline, interactive preview of the **0.39.0 baseline**, the
three Phase A design directions and the consolidated Phase B design
(**OpenHybrid Performance — B+ Teal / B+ Blue**):

- **0.39.0 baseline** — fresh captures of the released Studio 2.0 runtime
- **Concept A — Athletic Minimal** — editorial type, hairlines, vermilion action
- **Concept B — Performance Dashboard** — dense, colour-coded control room
- **Concept C — Premium Hybrid** — warm editorial craft, tonal surfaces, brass/evergreen
- **B+ Teal / B+ Blue** — one layout, two accent tokens, dark + light, 23 screens,
  10 active-workout scenarios and 6 Home states (Phase B)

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
  onboarding, component kit).
- **Theme:** Dark / Light.
- **Canvas size:** 320×568, 360×800, 390×844, 412×915, 430×932, 390×500
  (mobile keyboard), 768×1024, 1024×768, 1440×900, 1920×1080.
- **Performance states (B+ only):** athlete state (populated, empty, rest,
  deload, missed, returning) and active-workout scenario (normal, long,
  superset, unilateral, bodyweight, RPE, paused, completed, edited, focus).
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
| **Progress** | Switch 4W / 12W / 6M / 1Y and Strength / Volume / Running / Bodyweight; in B and C select **Conditioning** for an explicit empty state, then return to Strength |
| **Plans** | Toggle Week / Month; select another day; **Adjust week / Reschedule / Shape this week** to move Saturday’s long run (keep / Friday / Sunday); **Edit plan** to cycle settings, Escape or Save |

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
  js/
    data.js               shared synthetic athlete + trend series
    icons.js              original inline SVG icon set
    shared.js             escaping, chart/ring helpers, sheets, toast
    concept-a.js          Concept A markup, state and events
    concept-b.js          Concept B markup, state and events
    concept-c.js          Concept C markup, state and events
    app.js                workbench state + URL/hash sync + mount/render
```

No real athlete, health or location data is used. No network requests are made
at runtime. System font stacks are used, so no fonts are bundled or licensed
here.

## Evidence and verification

- Capture: `node scripts/studio3-capture.mjs` (baseline + concepts + contact sheets)
- Verify: `node scripts/studio3-verify.mjs` (98 checks, synthetic/local only)
- Report: [`docs/design/studio-3.0/DELIVERY_REPORT.md`](../../docs/design/studio-3.0/DELIVERY_REPORT.md)
- Research: [`docs/design/studio-3.0/RESEARCH.md`](../../docs/design/studio-3.0/RESEARCH.md)
- Design systems: [`docs/design/studio-3.0/CONCEPTS.md`](../../docs/design/studio-3.0/CONCEPTS.md)
