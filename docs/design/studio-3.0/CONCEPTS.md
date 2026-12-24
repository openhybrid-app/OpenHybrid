# Studio 3.0 — the three visual directions

All three concepts use the same synthetic athlete and dataset
(`prototype/studio3/js/data.js`), the same five prototype screens (Home, Train,
Active workout, Progress, Plans), both dark and light themes, and local-only
system fonts and inline SVG. They are **structurally different**: screen
markup, information order, navigation presentation, component composition and
chart treatment change between directions, not only colour tokens.

Source of truth for each direction is its live CSS/JS pair:

| Direction | Stylesheet | Renderer |
|---|---|---|
| A — Athletic Minimal | `prototype/studio3/styles/concept-a.css` | `prototype/studio3/js/concept-a.js` |
| B — Performance Dashboard | `prototype/studio3/styles/concept-b.css` | `prototype/studio3/js/concept-b.js` |
| C — Premium Hybrid | `prototype/studio3/styles/concept-c.css` | `prototype/studio3/js/concept-c.js` |

Shared preview chrome lives in `prototype/studio3/styles/base.css`, shared
escaping/chart/ring/sheet helpers in `prototype/studio3/js/shared.js`, and the
preview state machine in `prototype/studio3/js/app.js`.

---

## Concept A — Athletic Minimal

**Premise.** An editorial athletics poster that happens to log. Big uppercase
grotesque headlines, warm paper / charcoal, hairline rules instead of card
borders, one vermilion action colour. The active workout behaves like a
barbell-first paper log: giant weight/reps inputs, flat set table, rest as a
quiet bottom strip. Navigation is top text on tablet/desktop and a text-only
bottom bar on mobile.

**Distinct structural choices**

- Home renders as a two-column editorial spread: a monumental two-line
  “UPPER / STRENGTH” title, a single hairline readiness strip (score + HRV/RHR/
  sleep + tiny 7-day bars), then one full-width vermilion Start block. Week
  strip, plan list, coach note and recent results are hairline-separated lists,
  never boxed cards.
- Train is a typographic index: numbered quick-start blocks, routine selector
  list, and a live routine preview on the right (on mobile below the list)
  with exercise targets and last loads.
- Active workout uses a dominant numeric set form, a five-button RIR row, a
  flat set ledger, a compact rest bar and a collapsed `<details>` coach block.
- Progress uses straight editorial charts with ink line + vermilion endpoint,
  large estimated 1RM, KPI grid, PR table and single-colour balance bars.
- Plans uses an outlined 4-segment block timeline, week/month schedule toggle,
  selected-day detail and upcoming/adherence lists.

**Design-system fundamentals**

| Area | Specification |
|---|---|
| Palette (dark) | bg `#111312`, surface `#171a18`, surface-2 `#1f2320`, ink `#f2f0e9`, muted `#a3a79f`, line `rgba(242,240,233,.13)`, accent/action `#ff5c38`, action ink `#1b0702`, good `#9fe4cf`, bad `#ff8a76` |
| Palette (light) | bg `#f4f1e9`, ink `#141614`, muted `#5d625b`, line `rgba(20,22,20,.15)`, accent `#bd3816`, action `#c53a18`, action ink `#fff8f2`, good `#0a6a58`, bad `#a62b1b` |
| Typography | Display/body `"Helvetica Neue", "Arial Narrow", Helvetica, Arial, system-ui, sans-serif`; mono labels/numerals `ui-monospace, "SF Mono", Menlo, Consolas, monospace`. Display headings are uppercase 750–800 with tight tracking (−.045 to −.06em); labels are 9–11px mono uppercase. |
| Spacing & radius | 4px base rhythm; 2px control radius, 3–4px corners; hairline borders do most grouping; generous 18–40px page gutters and 20–64px inter-section gaps. |
| Surfaces/elevation | Flat ink-on-paper/charcoal; surfaces only for inputs, quick-start blocks and overlay sheets. No shadows on ordinary content; depth comes from rules and scale. |
| Buttons/states | Primary blocks/actions in vermilion with dark ink; hover brightens, active darkens; quiet actions are 44px text/underline controls; focus ring `#ffd3b8` (dark) / `#8c2a10` (light), 3px offset 2px. |
| Navigation/icons | Desktop top text nav with a 2px vermilion active rule; mobile bottom text-only bar with active top rule; original 1.8px stroke icons used sparingly for arrows, play/pause, shields. |
| Charts | Hand-authored SVG `.a-chart`: thin grid lines, mono axis labels, 2.2px ink line, 11% accent area tint, accent end dot; no gradients. |
| Inputs/forms | Active weight/reps are 44px-high, 2.5rem display black numerals inside flat outlined fields; RIR is a 5-cell button row; numeric inputs hide spinners and keep labels. |
| Cards/lists | Almost no cards. Lists use `index • name / metadata • right-aligned target` rows separated by 1px lines. Sheets use 6px corners and the shared overlay layer. |
| Motion | Functional colour/opacity transitions (120–160ms) and rest progress width; respects `prefers-reduced-motion`. |
| Key contrast (measured) | Dark: ink/bg 16.36:1, ink/surface 15.38:1, muted/bg 7.63:1, action-ink/action 6.35:1, accent/bg 6.58:1, good/bg 12.86:1. Light: ink/bg 16.11:1, muted/bg 5.53:1, action-ink/action 5.00:1, accent/bg 4.97:1, good/bg 5.79:1. |

**Why it is not just a recolour.** A changes opacity, border, card and
background usage completely: there are no filled cards on Home or Progress,
navigation is textual, active logging is a table with flat fields rather than
chips/cards, and hierarchy is carried by a 3–5rem display face.

---

## Concept B — Performance Dashboard

**Premise.** A calm control room for an athlete: dense but ordered, with
semantic colour doing real work. Near-black blue-ink dark theme, cool grey
light theme, compact cards, mono numerals and a slim icon rail on desktop
(72px) or icon+label bottom bar on mobile. Readiness, training load, today and
the week are visible together.

**Distinct structural choices**

- Home is a 7-card dashboard grid: readiness ring + load bar, today's session
  card with exercise chips, a 7-day week strip, Next best action, Recent
  activity, Achievements, and a full-width Training pulse panel (volume and
  readiness mini bar charts + plain-language trend notes). On desktop it is a
  3-column card mosaic; on tablet 2 columns.
- Train adds a “Session launchpad” header, a next-scheduled strip, three
  quick-start tiles with coloured type icons, a saved-routine column and a
  routine preview card with target/last columns and a primary Start routine.
- Active workout is a cockpit: top exercise rail, logger card with target
  strip and coloured RIR scale, flat set-log table with status chips, coach
  notes accordion, and a desktop side column with live session totals and an
  exercise queue. Rest is a dedicated bottom bar with ring, time, progress and
  +30s/Skip.
- Progress is chart-led analytics: four coloured KPI tiles with sparklines,
  a switchable metric chart (Strength / Volume / Running / Bodyweight /
  Conditioning), muscle distribution bars with categorical colours, PR table
  with type chips and an endurance panel with 8-week run bars. Conditioning is
  an interactive, explicit empty state.
- Plans is a planning board: 8-week block rail with filled/current/upcoming
  states, a month-first calendar with week toggle, selected-day detail with
  soft action, upcoming list with type icons and an adherence ring.

**Design-system fundamentals**

| Area | Specification |
|---|---|
| Palette (dark) | bg `#090d12`, panel `#10161e`, panel-2 `#151d27`, ink `#eef4f9`, muted `#94a3b5`, line `#223041`, action `#4da3ff`, action ink `#04121f`; semantic data colours: cyan `#4da3ff`, violet `#b197fc`, green `#5be49b`, amber `#ffb547`, orange `#ff8a4c`, pink `#ff86b3` |
| Palette (light) | bg `#eef2f7`, panel `#ffffff`, panel-2 `#f5f8fc`, ink `#0f1823`, muted `#4f6074`, line `#d5e0eb`, action `#1769d2`, action ink `#ffffff`, semantic colours darkened for AA (`#6947c6`, `#0a7a53`, `#8c5704`, `#b04518`, `#a52a5b`) |
| Typography | System UI sans for labels/headings; `ui-monospace, "SF Mono", Menlo, Consolas, monospace` for every metric, time, chart axis and compact label. Headings 750–760 weight with −.02 to −.04em tracking; labels 8–11px uppercase with .06–.08em tracking. |
| Spacing & radius | 4px base; 9–14px card padding, 10–14px grid gaps, 14px card radius, 9–11px controls, pill chips. Compact density is deliberate. |
| Surfaces/elevation | Layered panels (bg → panel → panel-2 → panel-3) with 1px borders and soft large shadows only on overlay sheets/rest bar. No glow/glass. |
| Buttons/states | Primary/action blue with dark ink (light: white on blue 5.27:1); ghost buttons 1px outline; soft blue tinted secondary; 44px minimum height; focus ring 3px. |
| Navigation/icons | 72px icon rail on desktop (Home/Train/Progress/Plans + avatar), 58px bottom bar on mobile; 1.8px stroke icons with small labels; active state = cyan inset/left indicator. |
| Charts | SVG line/area chart with labelled y/x ticks, 15% cyan area fill, 2.5px cyan line; KPI sparklines in semantic colours; bar charts for volume/readiness/endurance; all charts carry `role="img"` + text summaries. |
| Inputs/forms | Active weight/reps use compact mono numerals (1.92rem) in bordered input cards; RIR is a 5-button 44px scale; log button shows both action and computed load. |
| Cards/lists | Cards are first-class grouping units; rows use panel-2 insets and status pills (Done/Next/Planned); tables use 1px rules and wrap in horizontal scroll containers for extreme scale. |
| Motion | Short transitions on filter/rest bars; ring stroke progress; reduced-motion supported. |
| Key contrast (measured) | Dark: ink/panel 16.39:1, muted/panel 7.07:1, action-ink/action 7.20:1, cyan/panel 6.92:1, green/panel 11.26:1, violet/panel 7.53:1, amber/panel 10.34:1. Light: ink/panel 17.87:1, muted/panel 6.45:1, action-ink/action 5.27:1, cyan/panel 5.27:1, green/panel 5.35:1, violet/panel 6.33:1, amber/panel 6.03:1. |

**Why it is not just a recolour.** B uses contained panels, mono data
typography, semantic category colour, sparklines, progress rings, status pills,
a side rail and a much denser screen composition. The same dataset is arranged
into a dashboard grid rather than an editorial spread or tonal journey.

---

## Concept C — Premium Hybrid

**Premise.** A warm, considered training journal with the analytical
confidence of a performance tool. Deep evergreen surfaces, porcelain light
mode, brass and mint accents, editorial serif display type (Iowan Old Style /
Palatino / Georgia stack), tonal gradients only inside selected hero surfaces
and chart fills, generous radii and a refined left rail on desktop. The only
direction that uses serif display typography, a 235px editorial rail and a
floating pill dock.

**Distinct structural choices**

- Home is a personal briefing: serif “Good morning, Alex.”, a tonal readiness
  panel with a brass arc gauge and three supporting signals, a framed Today
  card with exercise list and tonal primary action, then a weekly rhythm strip,
  coach quote card, recent list with best mark and a consistency card. Desktop
  splits into a 1.14fr / .86fr editorial grid beside a 236px rail.
- Train is a studio: tonal “Today” feature card with exercise targets, a
  quick-start rail, horizontally snapping routine cards, and an “Inside this
  routine” preview panel. Desktop places today’s feature beside a vertical
  quick-start list.
- Active workout is a focused ritual: a single tonal set card with large serif
  weight and reps split by a hairline, a pill RIR scale, a brass complete-set
  button, a compact set-pill strip, a separate rest card with ring timer, and
  a collapsed coach quote/cues panel. Desktop adds a session card and plan
  rhythm note in a right column.
- Progress is editorial analytics: a large gradient-filled chart card, a
  six-row Snapshot list, plain-language “What changed” numbered notes, PR
  table, stepped muscle balance bars and an endurance panel with brass-ended
  run bars. Conditioning shows a tonal empty card (“Nothing logged here yet.”).
- Plans is a journey: 8-node timeline rail with phase bands, week/month
  agenda/grid, a selected-day tonal card with soft action, adherence with large
  serif percentage and hairline progress, and a coming-up list.

**Design-system fundamentals**

| Area | Specification |
|---|---|
| Palette (dark) | bg `#101713`, surface `#16211b`, surface-2 `#1d2b23`, surface-3 `#26382d`, ink `#f3efe6`, muted `#aab6ab`, line `rgba(243,239,230,.10)`, brass `#d8b56b`, brass ink `#1b1408`, mint `#9fe4cf`, warn `#f0c36a` |
| Palette (light) | bg `#f4f1ea`, surface `#fcfaf5`, surface-2 `#f0ece2`, surface-3 `#e7e2d6`, ink `#1b241e`, muted `#566359`, line `rgba(27,36,30,.11)`, brass `#7c5314`, action `#0e5d4d`, action ink `#fbf7ee`, mint `#0c6252`, warn `#855607` |
| Typography | Display `"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif` for greetings, page titles, card titles, big numbers and quotes; body system UI sans; small metric/eyebrow labels sans uppercase with wide tracking (.12–.13em). |
| Spacing & radius | 4px base with more generous 14–24px insets; cards 22–28px radius, controls/buttons fully rounded pills (999px), sheets 26px corners. |
| Surfaces/elevation | Two restrained linear tonal gradients (`--c-card-grad`, `--c-hero-grad`) on hero cards and chart cards; otherwise flat surfaces with 1px warm hairlines. Soft elevation (`--c-shadow`) reserved for feature cards, overlays and floating dock. |
| Buttons/states | Primary pill in brass (dark) / evergreen (light), ghost outlined pill, soft tonal pill; 48–56px primary heights; pressed translate; focus ring 3px sharp brass/evergreen. |
| Navigation/icons | 236px text+icon editorial sidebar on desktop; mobile floating pill dock (inset 14px, 24px radius) with muted icons, active brass-tinted pill. Original stroke icons with a diamond-globe mark and retained wordmark. |
| Charts | SVG chart with brass 2.2px line, gradient area fill (`#cAreaGrad`), subtle grid and muted sans axis labels; gold highlight on chart endpoint; run bars in mint with final brass bar. Labels/values always accompany colour. |
| Inputs/forms | Active weight/reps are large display-serif numerals (3.2rem, viewport-capped at extreme text sizes) with one vertical divider; pill RIR selector; input focus draws a 2px offset outline around the field group. |
| Cards/lists | Feature cards are tonal gradients; quiet lists use thin dividers and serif row titles; tables use display-serif first column; pills/badges carry status text, never colour alone. |
| Motion | Sheet rise/fade, 200ms chevron rotation, rest ring stroke transition, chart and column transitions; all disabled under reduced motion. |
| Key contrast (measured) | Dark: ink/surface 14.44:1, muted/surface 7.88:1, action-ink/action 9.34:1, brass/surface 8.47:1, mint/surface 11.42:1, warn/surface 10.04:1. Light: ink/surface 15.28:1, muted/surface 6.06:1, action-ink/action 7.30:1, brass/surface 6.48:1, mint/surface 6.98:1, warn/surface 6.04:1. |

**Why it is not just a recolour.** C changes the type system (serif display +
sans UI), navigation pattern (236px editorial rail + floating dock), surface
language (tonal gradients, 22–28px radii, brass/evergreen), home information
architecture (briefing column + right rail), active logging (set card, pills
and separate rest card) and chart styling (gradient-filled hero charts).

---

## Cross-direction foundations shared by all three

- **Screen set:** Home, Train, Active strength workout, Progress, Plans.
- **Shared data:** one deterministic fictional athlete; readiness 82; today
  Upper Strength; 1/10 sets logged at the open of Active; 4-week history,
  64 working sets, PRs and 18.4 km running.
- **Targets:** all interactive controls are ≥44×44 CSS px; all screens have one
  visible `h1`; all interactive controls have accessible names; no external
  network requests; keyboard focus rings, sheet Escape/focus return, native
  `<details>` disclosures, `aria-pressed` toggles and `role="img"` chart
  summaries.
- **Responsive strategy:** the prototype viewport is a CSS container; layouts
  use container queries to move from mobile to tablet/desktop compositions.
  The three directions adapt navigation and column structure differently.
- **200% text:** at 390×844 with a 32px root font, every direction and screen
  passes the audit with zero horizontal overflow and zero clipped content
  labels (compact app-bar title caps are deliberately viewport-capped). Tables
  in B/C use their own local scroll containers at extreme scale.
- **Reduced motion:** `prefers-reduced-motion` suppresses transitions and
  animations across the workbench and prototypes.
