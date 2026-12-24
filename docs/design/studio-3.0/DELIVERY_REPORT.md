# Studio 3.0 Product Design Overhaul — Phase A delivery report

**Status:** Phase A visual exploration delivered for owner review.  
**Baseline preserved:** production **OpenHybrid 0.39.0** (Studio 2.0 / Android
versionCode 1659 / schema v23) is unchanged. No Phase 4C implementation, merge,
deploy, tag or release was performed.  
**Deliverable:** local interactive preview with the 0.39.0 baseline, three
original directions (A/B/C), before/after contact sheets, research, design
system notes and verification evidence.

---

## 1. Honest critique of the released 0.39.0 interface

Studio 2.0 is a solid engineering foundation and a genuine accessibility
improvement: the four destinations are predictable, data stays local, the
desktop rails exist, dark/light themes work, and the existing tap-map and
responsive gates are strong. The critique below is therefore about **visual
outcome and composition**, not whether the app functions.

Observed from fresh captures of the 0.39.0 runtime with the synthetic athlete
(see `screenshots/baseline/` and all contact sheets):

1. **Mobile still reads as the pre-Studio app with a new coat of paint.** On
   Home at 390px the first fold is a greeting, a small “Today’s planned
   workout” eyebrow, a medium-weight title, three summary metrics, a teal Start
   button, then a separate **Recovery “Daily check-in”** card and a “This week”
   strip. The training decision is one item among several stacked cards rather
   than the reason the screen exists. Nothing in the mobile layout announces a
   new design era; the Studio promise is more visible in the documentation than
   in the first screen.
2. **Readiness and coaching do not resolve into a clear decision.**
   On the captured Home state, “Recovery” is presented as a manual check-in
   (sleep · mood · soreness), not as a readiness verdict tied to today’s
   session. A readiness score, its contributors and the coaching consequence
   are not composed into one legible block. The “Weekly performance” panel
   also shows `0 kg` / `0 min` with flat sparklines on a Monday — technically
   honest, visually like an empty analytics dashboard, and it gives a new week
   a negative “zero” feeling instead of showing the plan and recent history.
3. **Card sameness flattens hierarchy.** Home, Train, Progress and Plans all
   rely on the same rounded surface + border + small caps label treatment.
   Because almost everything is a card or an inset card, the eye has few
   entry points. Tiny 10–11px labels and metadata are used widely, making the
   interface legible but not effortless on a phone.
4. **The active workout is functionally rich but compositionally noisy.**
   The 0.39.0 cockpit packs the exercise rail, suggestion card, previous
   values, kilos, reps, RIR chips, Log Set, rest timer, set table, notes and
   multiple chip-style actions into a dense field of similar-weight surfaces.
   The primary act — “enter today’s weight/reps/RIR and complete this set” —
   does not dominate the screen; the suggested load and RIR are repeated in
   small labels while the main inputs are modest. Under a barbell, the
   hierarchy should be obvious in under a second.
5. **Progress is information-dense but not insight-led.** The baseline shows
   `41,697 kg lifted` as a strong hero number, then a lot of small controls,
   chart chrome and cards below it. Filters and tabs look like admin controls,
   axis labels are tiny on mobile, and the connection between “what changed”
   and “what should I do” is left to the athlete to infer. The baseline also
   spreads attention across many similar summary surfaces instead of one
   dominant trend with supporting tables.
6. **Plans feels like a settings page with cards inside cards.** The programme,
   today card, week calendar, adaptive recommendations and editing affordances
   compete in the same vertical stack. Scheduling is possible, but the visual
   centre of gravity (where am I in the block, what is coming next, what can I
   move?) is not obvious at a glance.
7. **Desktop uses the space, but unevenly.** The 0.39.0 desktop shell is a
   real improvement — persistent sidebar, useful information density, active
   workout side summary. Yet cards stay narrow and small-typed inside a wide
   canvas, leaving large empty regions while labels remain tiny; the result
   reads like an admin dashboard rather than a designed training workspace.
8. **Brand character is restrained to the point of invisibility.** Warm paper,
   charcoal and teal are coherent, but the visible result is close to a generic
   fitness/productivity UI. The wordmark is recognisable; the *experience* is
   not yet distinctive. Studio 3.0 must be felt in composition, typography,
   navigation and interaction rhythm — not just tokens.

**What to keep from 0.39.0:** local-first behaviour, destination registry and
routes, schema and data ownership, accessible names and focus management,
bottom-sheet semantics, 44px targets, dark/light parity, offline/PWA
precaching strategy, synthetic fixtures and the release/verification discipline.

---

## 2. Research references and findings

Full source list and observations: [`RESEARCH.md`](RESEARCH.md). Public
references reviewed on 24 December 2026 included:

- [Hevy interface gallery](https://www.marvlous.com/ios/hevy) / [Google Play](https://play.google.com/store/apps/details?id=com.hevy)
- [Strong](https://www.strong.app/)
- [Liftin'](https://liftinapp.co/)
- [Bevel](https://www.bevel.health/)
- [WHOOP — Navigating the App](https://support.whoop.com/s/article/Navigating-the-WHOOP-Mobile-App?language=en_US)
- [Strava gallery](https://www.marvlous.com/ios/strava) / [Pratt IXD critique](https://ixd.prattsi.org/2025/09/design-critique-strava-ios-app-2)
- [Apple Fitness activity summary guide](https://support.apple.com/guide/iphone/see-your-activity-summary-iph4c34a8a95/ios)
- [Garmin Connect](https://www.garmin.com/apps/gcmobile)
- [Athlytic](https://athlyticapp.com/)
- [Linear — a calmer interface](https://linear.app/now/behind-the-latest-design-refresh)
- [Fitness App Design guidance (secondary synthesis)](https://madegooddesigns.com/fitness-app-design)

**Findings that shaped the three concepts**

1. **Readiness must lead to an action, not a score.** Bevel, WHOOP and
   Athlytic all pair recovery with interpretation. Our directions turn
   “Readiness 82” into “Primed — green light”, tie it to today’s session and
   label synthetic/estimated provenance.
2. **The logging loop should be the quietest, fastest screen.** Strong, Hevy
   and common practice converge on pre-filled previous values, a single
   dominant set action, one-tap completion and a rest timer that does not bury
   the next set. All three directions simplify the active workout around
   weight / reps / RIR → complete → rest → next exercise.
3. **Colour needs a job.** WHOOP/Apple/Garmin show the power and the risk of
   colour-coded rings and tiles. B uses intentional semantic colours (violet =
   strength, cyan = run/action, green = recovery/done, amber = hybrid/load)
   with labels; A restricts colour to action/selection/status; C uses tonal
   brass/evergreen/mint with values always printed.
4. **Activity summaries need strength + endurance in one athlete.** Strava-style
   cards are good for run metadata but a social feed does not belong in a
   local-first trainer. Progress in each concept includes both strength and
   running with labelled estimates and empty states.
5. **Calm chrome beats decoration.** Linear’s point that navigation should
   recede and structure should be “felt not seen” directly shaped desktop
   shells (top nav in A, icon rail in B, editorial rail in C) and the decision
   to keep the active workout free of persistent primary navigation.
6. **Do not clone signature visuals.** No rings, feed, gradients, typography,
   icons, screenshots or palettes from any researched product were copied.
   Names, marks and data are original OpenHybrid / fictional synthetic athlete
   content; all assets are local and hand-authored.

---

## 3. The three directions

Detailed tokens, typography, components, motion and measured contrast are in
[`CONCEPTS.md`](CONCEPTS.md).

| | Concept A — Athletic Minimal | Concept B — Performance Dashboard | Concept C — Premium Hybrid |
|---|---|---|---|
| Idea | Editorial athletics poster: type, hairlines, one vermilion signal | Calm control room: dense, ordered, semantic data colour | Warm premium training journal: serif, tonal surfaces, brass/evergreen |
| Structure | Hero headline + hairline readiness strip + one full-width action; text top nav / text bottom nav; active is giant inputs + flat ledger + rest strip; Progress is ink-line chart + tables; Plans is 4-segment block + week/month grid | 7-card dashboard mosaic + Training pulse; 72px icon rail / icon bottom nav; active cockpit with side session + queue; Progress filter bar + KPI tiles + chart + muscle/PR/endurance panels; Plans block rail + month-first calendar + side cards | Two-column editorial briefing; 236px text rail / floating pill dock; hero tonal cards with subtle gradients; active single tonal set card + set pills + rest card + side notes; Progress gradient chart + Snapshot + “What changed”; Plans timeline nodes + agenda/grid |
| Typography | Helvetica Neue/display uppercase 800, mono labels; bold, tight | System sans + mono metrics; compact uppercase labels | Iowan/Palatino/Georgia serif display + sans UI; sentence-case, large serif numerals |
| Palette | Charcoal/paper, vermilion `#ff5c38` / `#c53a18`, mint status | Blue-ink/near-white, action blue, semantic violet/cyan/green/amber/pink | Evergreen/porcelain, brass `#d8b56b` / `#7c5314`, mint, deep evergreen action |
| Active identity | Barbell-first “paper log” | Instrumented cockpit | Focused ritual card |
| Best for | Speed, restraint, strongest reduction of legacy card clutter | Data-rich athletes, explicit status and filters | Distinctive OpenHybrid identity and premium editorial hierarchy |

**Shared prototype scope:** the same five screens, synthetic athlete,
readiness 82, planned Upper Strength session, 1 completed set at open, RIR 2,
rest timer, 7-day readiness, 4-week trends, PRs, muscle distribution and
running data. Every concept is interactive: Start/Preview, set logging with
RIR changes and rest, exercise switching, collapsible coach notes, period and
metric filters, conditioning empty states, week/month calendar, day selection,
reschedule sheet and edit-plan sheet.

---

## 4. Preview location and launch instructions

The preview is a static, zero-dependency local web app under
`prototype/studio3/`. It makes no network requests and uses no build step.

```bash
# from the repository root (or this worktree)
node prototype/studio3/serve.mjs
# open http://127.0.0.1:8080/prototype/studio3/
```

- `PORT=8090 node prototype/studio3/serve.mjs` changes the port.
- A plain local server also works if it serves the repository root, e.g.
  `python3 -m http.server 8080 --bind 127.0.0.1` and then open
  `http://127.0.0.1:8080/prototype/studio3/`.
- **Why repository root?** Baseline captures are read from
  `docs/design/studio-3.0/screenshots/baseline/`; serving the repo root lets
  the workbench show the captured 0.39.0 baseline beside the live concepts.

**Workbench controls**

- **Direction:** Studio 2.0 baseline (captured 0.39.0) · A · B · C.
- **Screen:** Home · Train · Active workout · Progress · Plans.
- **Theme:** Dark · Light.
- **Canvas size:** Mobile 360×800 / 390×844 / 412×915; Tablet 768×1024 /
  1024×768; Desktop 1440×900 / 1920×1080.
- **Open canvas ↗** opens the current prototype without workbench chrome in a
  new tab; shareable URLs use
  `?embed=1&concept=a|b|c&screen=home|train|active|progress|plans&theme=dark|light&vp=390x844`.
- In-preview interactions stay live: use the prototype itself to start a
  workout, log sets, skip rest, switch charts, move the long run, edit plan
  settings and open sheets. Nothing writes to application storage.
- Baseline option shows the fresh 0.39.0 capture for the selected screen,
  theme and viewport; it is a visual reference, not a live copy of the app.

**Source map**

| Path | Purpose |
|---|---|
| `prototype/studio3/index.html` | preview shell / controls / stage |
| `prototype/studio3/styles/base.css` | workbench chrome, shared overlay/sheet/toast basics |
| `prototype/studio3/styles/concept-{a,b,c}.css` | independent design systems per direction |
| `prototype/studio3/js/data.js` | deterministic fictional synthetic athlete dataset |
| `prototype/studio3/js/concept-{a,b,c}.js` | independent markup, state and interactions per direction |
| `prototype/studio3/js/shared.js` | escaping, SVG chart/ring helpers, modal sheet/toast, focus return |
| `prototype/studio3/js/app.js` | workbench state, URL sync, theme/size/concept switching |
| `prototype/studio3/serve.mjs` | zero-dependency local server |
| `scripts/studio3-capture.mjs` | baseline, concept and contact-sheet capture |
| `scripts/studio3-verify.mjs` | 98 automated preview/prototype/a11y/contrast/evidence checks |

`prototype/studio3/README.md` contains the same launch notes plus interaction
details and direct embed URLs.

---

## 5. Screenshot comparison gallery

Fresh baseline captures were taken from the real 0.39.0 app using the
deterministic synthetic athlete (`scripts/lib/synthetic-athlete.mjs`). After
captures come from the final live prototypes with the shared synthetic dataset
(`prototype/studio3/js/data.js`). Every capture reported zero page errors and
zero horizontal overflow.

**Complete indexed repository gallery:** [`GALLERY.md`](GALLERY.md) — links every contact sheet and every individual baseline/after screenshot.

### Contact sheets (Baseline · A · B · C)

All sheets include **Baseline 0.39.0, A, B and C** in that column order.

| Required viewport | Dark | Light |
|---|---|---|
| 360×800 | [contact-dark-360x800.jpg](contact-sheets/contact-dark-360x800.jpg) | [contact-light-360x800.jpg](contact-sheets/contact-light-360x800.jpg) |
| 390×844 | [contact-dark-390x844.jpg](contact-sheets/contact-dark-390x844.jpg) | [contact-light-390x844.jpg](contact-sheets/contact-light-390x844.jpg) |
| 412×915 | [contact-dark-412x915.jpg](contact-sheets/contact-dark-412x915.jpg) | [contact-light-412x915.jpg](contact-sheets/contact-light-412x915.jpg) |
| 768×1024 | [contact-dark-768x1024.jpg](contact-sheets/contact-dark-768x1024.jpg) | [contact-light-768x1024.jpg](contact-sheets/contact-light-768x1024.jpg) |
| 1024×768 | [contact-dark-1024x768.jpg](contact-sheets/contact-dark-1024x768.jpg) | [contact-light-1024x768.jpg](contact-sheets/contact-light-1024x768.jpg) |
| 1440×900 | [contact-dark-1440x900.jpg](contact-sheets/contact-dark-1440x900.jpg) | [contact-light-1440x900.jpg](contact-sheets/contact-light-1440x900.jpg) |
| 1920×1080 | [contact-dark-1920x1080.jpg](contact-sheets/contact-dark-1920x1080.jpg) | [contact-light-1920x1080.jpg](contact-sheets/contact-light-1920x1080.jpg) |

Each viewport sheet compares the three core adaptation screens: **Home,
Active workout, Progress**. The complete five-screen galleries (adding **Train**
and **Plans**) are:

- [All five screens — dark — 390×844](contact-sheets/all-screens-dark-390x844.jpg)
- [All five screens — light — 390×844](contact-sheets/all-screens-light-390x844.jpg)
- [All five screens — dark — 1440×900](contact-sheets/all-screens-dark-1440x900.jpg)
- [All five screens — light — 1440×900](contact-sheets/all-screens-light-1440x900.jpg)

Embedded highlights:

![Dark 390×844 contact sheet](contact-sheets/contact-dark-390x844.jpg)

![Light 390×844 contact sheet](contact-sheets/contact-light-390x844.jpg)

![Dark 1440×900 contact sheet](contact-sheets/contact-dark-1440x900.jpg)

![All five screens dark 390×844](contact-sheets/all-screens-dark-390x844.jpg)

**Individual images:** `screenshots/baseline/<theme>/<screen>-<vp>.png` (70),
`screenshots/after/<concept>/<theme>/<screen>-<vp>.png` (150 stored from the
capture matrix), interactive HTML sheets in `contact-sheets/*.html`, workbench
screens in `screenshots/workbench/`. Manifests:
`screenshots/baseline/manifest.json` and `screenshots/after/manifest.json`.

**Visual QA performed while inspecting renders:** corrected Concept A chart
styles that initially rendered with default black SVG fills; corrected the
preview stage height in embed mode; moved A’s week strip ahead of the plan list
so the first fold carries the week; removed stretched empty areas in B’s Home
cards and added the Training pulse panel to balance desktop Home; fixed the
C desktop Plans column density so Coming up fits; tuned all three for 200%
text; fixed a 43px rest button in A (now 44px) and verified zero overflow and
zero clipped labels at 200% text across all concepts/screens.

---

## 6. Strengths and weaknesses of each concept

### Concept A — Athletic Minimal

**Strengths**

- The strongest break from 0.39.0 in character and hierarchy; large
  typography, hairline composition and the restrained vermilion action read
  immediately as an original athletic editorial language.
- Very fast scanning on Home and Active. “82.5 / 5 / RIR 2 / Log set” is the
  clearest one-glance barbell logger of the three.
- Strong accessibility profile: high contrast, simple flat focusable controls,
  clear 44px targets, straightforward light theme.
- Lowest visual “chrome” cost: removes card repetition and lets content scale
  without a component library.

**Weaknesses**

- Sparse: on 1440×900 several screens deliberately leave large blank lower
  areas; might read as under-designed to users expecting richer analytics.
- Small uppercase mono labels are a deliberate editorial device but some users
  may find all-caps metadata tiring over long sessions.
- Mobile Train and Home still require scrolling for full routine preview /
  upcoming details; the selected routine preview can sit below the fold.
- Progress is elegant but less immediately expressive for users who want
  readiness/load storytelling or colour-coded categories; balance bars use a
  single accent.
- Calendar cells are very compact at 360px; robust 44px targets pass, but
  month navigation would need careful expansion for real editing flows.

### Concept B — Performance Dashboard

**Strengths**

- Best at-a-glance operational picture: readiness, load, today’s session and
  week are visible in one view; the desktop mosaic + Training pulse fills the
  canvas with genuine training context.
- Strongest analytics surface: switchable period/metric controls, KPI tiles
  with sparklines, labelled chart, semantic muscle bars, PR table and an
  honest interactive Conditioning empty state.
- Active cockpit is the most “instrumented”: target strip, RIR scale, set
  table, live session totals, exercise queue and rest bar work well together;
  desktop side column is useful without being required on mobile.
- Purposeful colour system is consistent and documented; dark/light themes both
  pass AA contrast checks for key pairs.

**Weaknesses**

- Densest of the three; small mono labels and many bordered panels can feel
  busy, especially on 360px mobile and at 200% text where rows wrap more.
- The card/grid language is closer to familiar fitness dashboards (and risks
  drifting toward generic AI dashboard aesthetics) unless the colour and copy
  discipline is maintained.
- Mobile Home becomes a long scroll (pulse card extends below the fold);
  readiness ring and Today card compete for first attention.
- More semantic colours to govern in production; any misuse of colour for
  non-semantic decoration would erode its meaning.
- Six-column PR table and dense data need horizontal handling at extreme text
  sizes.

### Concept C — Premium Hybrid

**Strengths**

- Most distinctive and recognisable OpenHybrid identity: warm serif display,
  evergreen/porcelain/brass/mint palette, tonal surfaces and the editorial
  side rail feel crafted rather than templated.
- Best overall hierarchy on Home: greeting → readiness arc → today card →
  week/coach/recent/consistency is calm, personal and decision-oriented;
  desktop composition is especially strong and fills the canvas naturally.
- Active workout has excellent focus: one tonal set card, large serif load,
  clear RIR pill, pill set strip, separate rest card and collapsed notes;
  one-handed primary action sits comfortably in the first viewport.
- Progress is compelling without being noisy: gradient chart, Snapshot,
  “What changed” plain-language insights, PR table, balance and endurance
  sections read like a premium editorial report. Plans’s journey timeline and
  agenda are the clearest “where am I” treatment.
- Strong measured contrast in both themes; 200% text passes cleanly.

**Weaknesses**

- Most aesthetically opinionated: serif display and brass/evergreen may feel
  too “lifestyle/luxury” to athletes expecting a hard-edged performance tool;
  owner taste is the key gate.
- Tonal gradients and tall rounded cards cost vertical space; mobile Plans and
  Progress are long scrolls, and some secondary content falls below the fold.
- Active desktop still leaves generous blank space beneath the logger; a
  production version should add real session context (History/notes/PR
  comparison) without filling it with decorative cards.
- Richer token surface (gradients, serif metrics, tonal borders) requires
  tighter governance when extended to Settings, Library, History and data
  forms; small caps labels must remain accessible.
- Set pills must scale to high set counts (5–8+) and real editing; production
  needs a compact ledger fallback beyond 4–5 sets.

---

## 7. Recommended direction and reasoning

**Recommendation: Concept C — Premium Hybrid as the lead direction**, with two
explicit borrowings before application-wide implementation:

1. **From Concept A:** its ruthless active-workout economy — the flat set
   ledger when set counts grow beyond pill-strip capacity, direct numeric
   fields and rest bar restraint. Keep C’s warm card/ritual composition for the
   first four sets, but make set history scan like A at scale.
2. **From Concept B:** its explicit all-metric filter incl. Conditioning empty
   state, and its live “Training pulse”/readiness context when data exists.
   C already has an empty state and Snapshot; extend that discipline to every
   metric and every missing-data condition.

**Why C over A or B**

- The brief asked for an original OpenHybrid identity that does not look like a
  generic AI dashboard, while combining athletic simplicity with analytics and
  premium hierarchy. C delivers the clearest identity shift from 0.39.0 —
  typography, surface treatment, navigation and composition all change — while
  keeping the information architecture clear and the logging loop simple.
- C’s Home and Progress demonstrate a stronger editorial decision-making
  hierarchy than B’s denser card mosaic without A’s sparse extremes. Its
  readiness arc and “What changed” copy turn data into a story; its active
  screen is as focused as A while feeling more considered.
- C has the highest ceiling for the rest of the product (History, Recovery,
  Library, Settings, Share Studio) because its serif/sans + tonal system can
  carry editorial and data moments without falling back to identical cards.
- It does not require data model, coaching, backup or telemetry changes; it is
  a presentation and composition direction.

**When A or B would be the better choice:** if the owner wants maximum
boldness with minimal visual surface, **A** is the strongest speed-first
counter-position; if the product priority is an unapologetically analytical
power-user dashboard and the brand can tolerate a more conventional fitness
dashboard language, **B** is the most information-rich. This Phase A delivery
does not implement any direction; owner visual selection is the required gate.

---

## 8. Proposed application-wide implementation roadmap

No application-wide code changes begin until the owner selects a direction
(after seeing and using the preview). The recommended path assumes C (with
adapted logging density from A and explicit data/empty-state discipline from
B). Each phase is a normal PR with verification; production deployment remains
a separate manual maintainer step.

| Phase | Scope | Key deliverables / exit gate |
|---|---|---|
| **0. Selection & contracts** | Owner reviews preview/contact sheets and chooses direction; agree which borrowings are in scope and which surfaces stay Studio 2.0 temporarily | Written direction decision, token/component ownership map, list of legacy selectors to retire, no data-model/backup/coaching changes. |
| **1. Foundations** | Implement direction tokens in `css/tokens.css` + `js/theme/tokens.js`; typography scale, surfaces, radius, focus states, semantic colour mapping, light/dark parity; shared icon adjustments if any | Token/contrast/guard checks; no screen markup yet or pilot on one isolated screen behind a class; preserve existing palette ids (`midnight`, `slate`, `forest`, `ember`) and theme-colour sync. |
| **2. Core loop — Home, Train, Active workout** | Refactor owning markup/renderers and CSS (not another override layer): Home decision-first layout, Train launchpad, Active logger (single set card → ledger fallback at high set counts), rest/timer handling, coach disclosures, save/finish flow | Real app integration with existing workout state and `.set-row` logger; verify Standard/Focus entry, finish review, resume, offline, Android WebView, keyboard/safe-area, 200% text; browser checks for logging/sets/PR/history save. |
| **3. Training insight — Progress & related analytics** | Progress landing, Exercise analytics, Running analytics, Recovery trends, Muscle load, History detail surfaces; chart primitives with labelled axes, no-data/partial-data states, period/metric filters | Chart values match existing calculation models exactly; no fabricated data; empty/offline/partial states; tests for filters, units, time zones, screen-reader chart summaries. |
| **4. Planning & scheduling** | Plans, calendar (week/month), Adaptive schedule, Quick builder, Session editor, Fit-to-time sheets; block timeline, reschedule/edit interactions | Preserve Phase 3 adaptive planning rules/storage, move/swap/skip semantics, undo; test scheduling, reload, rollback/undo and no writes on cancel. |
| **5. Remaining experience surfaces** | Library/exercise detail, Settings, onboarding/sex gate, Share Studio, backup/import, connected services, bodyweight, run live/recap/splits, demo controls | Apply selected design system through owning styles/screens; keep existing functional behaviour and privacy/legal copy; visual inspection at all required viewports and themes. |
| **6. Hardening, evidence & release** | Full tap map, browser suite, visual regression baselines, performance/capacity checks, accessibility audit, Android build/instrumentation/upgrade evidence; release documentation | All required checks green on exact head; privacy check; build-id/precache regenerated; owner-approved merge and separate manual production deployment + staged PWA/Android release. No store/automation changes without explicit owner approval. |

**Implementation rule:** replace or retire the legacy feature stylesheet rules
that own each screen in the same PR as its new markup; do not add a fourth
“override everything” stylesheet. Work in coherent vertical slices so any
unfinished screen still uses the shipped 0.39.0/previous phase behaviour.

---

## 9. Technical debt requiring remediation

1. **CSS override stacking.** Studio 2.0 is largely an override layer
   (`css/studio-2.css` + `css/brand-consistency.css`) over feature sheets
   (`styles.css`, `analytics.css`, `programs.css`, `progress.css`, `plans-studio.css`,
   etc.). A new direction cannot be added safely as another layer. Each owning
   stylesheet must be migrated in place, with dead selectors removed and a
   selector inventory tracked. The theme-literal ratchet (1,309 legacy colour
   literals at 0.39.0) should be driven down, not worked around.
2. **Markup depth and card nesting.** Legacy screens have utility wrappers,
   nested cards and `.set-row` structures that constrain composition and
   contribute to the noisy active workout. New renderers need cleaner semantic
   sections and reusable row/list primitives while preserving IDs/selectors
   required by existing browser checks until those tests migrate.
3. **Shared chart primitives.** The prototypes use a small SVG helper, but
   production analytics has many existing chart implementations. Consolidate
   axes, tick formatting, units (kg/lbs, km/mi), screen-reader summaries,
   gradient/pattern styling, empty/partial data and tooltip/focus behaviour
   into an owned pure chart module; never let visuals infer missing data.
4. **Readiness/coaching provenance.** The prototype’s 82 readiness score is
   synthetic. Production must only show readiness when the underlying local
   inputs exist and are fresh; otherwise show an honest unavailable state.
   Calculations and copy need to stay explainable, non-medical and consistent
   with existing coaching engines. Never add a manual “check-in” dressed up as
   a calculated score or vice versa.
5. **Browser/WebView feature baseline.** The prototypes use container queries,
   `color-mix()`, `min()` with `cqw`, `:focus-visible`, `inert`-style sheet
   behaviour and aspect-based SVG scaling. Before shipping, confirm support on
   the minimum Android WebView/iOS Safari baseline; provide fallbacks for
   `color-mix()` and container query units where needed, and re-run contrast
   checks if fallbacks change colours.
6. **Text scaling and compact chrome.** All three prototypes pass the 390×844
   200% root-text reflow check with zero overflow/clipped labels, using
   viewport-capped display sizes and compact app-bar caps for extreme text. In
   production, re-test each screen with Android font scaling, browser zoom and
   the app’s Default/Large/Extra-large text preference; prefer wrapping over
   capping where possible, and never truncate session-critical titles or
   values.
7. **Touch and safe-area composition.** At 0.39.0 the tap map is 61/61 origins,
   431 controls, 0 defects. Each new screen must keep ≥44px targets, bottom
   nav/dock safe-area clearance, rest bar vs system keyboard/gesture areas,
   safe-area top on Android WebView and focus return after sheets. The floating
   dock in C needs specific testing on devices with gesture navigation.
8. **High set counts and real logging.** Prototype set pills/strips assume 3–4
   sets; production must support 5–10+ sets, warm-ups, drop sets, unilaterals,
   RIR/RPE variants, notes per set, skipped sets, focus mode and kg/lbs
   conversion without losing the dominant weight/reps/RIR hierarchy.
9. **Data/state integration risk.** Prototypes intentionally do not touch
   `appState`, IndexedDB, migrations, backups, imports, health integrations,
   adaptive scheduling or share formats. Production integration must route all
   reads/writes through existing models, preserve no-write-on-cancel sheet
   semantics, offer Undo where applicable and test reload/export/import/restore.
10. **Screenshot and release hygiene.** Keep Phase A prototype assets isolated
    under `prototype/studio3/` and out of the production precache allowlist;
    regenerate `js/build-info.js` and `sw.js` only when shipped files change.
    Keep synthetic data, no real athlete data, privacy-safe screenshots and
    generated evidence manifests. Retire prototype-only helpers or adapt them
    intentionally rather than copying inline-HTML prototypes into runtime code.

---

## 10. Confirmation that production remains unchanged

- The work was performed in a separate worktree/branch
  (`opencode/studio-3.0-phase-a`) created from `public/main` at
  `04cd8d1dd0e1ec03a427d0a0e84bb27b032d4913`.
- **No application runtime source was modified:** no changes to `js/`, `css/`,
  `index.html`, `sw.js`, `manifest.json`, `android/`, package version,
  schema, data models, coaching calculations, backup formats, telemetry,
  offline behaviour or existing functional capabilities.
- **No merge, deploy, tag, release or publication occurred.** Cloudflare Worker
  `006386f0-1587-456f-b5a5-b0ecc0a6522b` (production 0.39.0, build
  `bc550779f037b`) and GitHub pre-release `OpenHybrid 0.39.0` remain untouched.
- All new files are confined to `prototype/studio3/`,
  `docs/design/studio-3.0/`, `scripts/studio3-capture.mjs` and
  `scripts/studio3-verify.mjs` (plus this report set). `documents`/screenshots
  were generated from read-only local runs with synthetic data only.
- **Repository gates:** `npm run verify` passed on the untouched 0.39.0 runtime
  with the new Phase A files present — privacy scan, typecheck, version,
  build-id, precache, workflow, theme guard, **4,574 Node tests** and smoke — so
  no application, build or release invariant was disturbed.
- Verification evidence for this delivery:
  `node scripts/studio3-verify.mjs` → **98 checks passed** (see
  `evidence/studio3-verify.txt`), covering workbench controls, baseline
  capture loading, prototype interactions, 7 viewports × 2 themes × 5 screens
  × 3 concepts, 44px targets, accessible names, focus rings, 200% text reflow,
  key token contrast and evidence completeness. Capture manifests report
  **70 baseline captures** and **150 after captures** with **0 failures** and
  **0 page errors**.
- **Awaiting:** owner visual selection and approval before any application-wide
  redesign or Phase 4C work begins.
