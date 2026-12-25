# Studio 3.0 Phase B.1 — Design specification

Status: prototype specification for owner review. Production is unchanged.

## 1. Direction

OpenHybrid Performance (B+) remains the visual language: warm paper / charcoal
surfaces, one teal primary action (Performance Blue alternative), system sans
typography, restrained tonal depth, thin dividers, compact brand mark, four
bottom destinations on mobile and a sidebar + multi-column dashboard on larger
screens. Phase B.1 refines density and hierarchy without changing direction.

Implementation: `prototype/studio3/styles/performance-b1.css` loads after
`performance.css`; it removes nested card borders, reduces headings/copy,
implements the new Home/Active/Progress/Plans/editor layouts, personalisation and
seasonal layers. No runtime CSS framework or web font is added.

## 2. App-wide simplification

- Cards use flat rounded surfaces without outlines; state is carried by surface
  tone, accent tint, dot/icon and explicit text label.
- Section headings/card titles are sentence case, smaller, tighter; uppercase
  eyebrow treatment is reduced to small sentence-case labels (no decorative
  uppercase tracking).
- Nested stats/day tiles/options/rows moved to surface separation; borders only
  where needed (e.g. timelines, inputs, ledger).
- Secondary/duplicate copy removed: e.g. Home no longer repeats “Recovery &
  readiness” + “Readiness” + Check-in status twice.
- Touch targets remain ≥44px for primary/secondary controls and icon buttons;
  minimum body/supporting text remains readable; at 200% root scaling key
  layouts wrap without horizontal overflow.
- Measured outcome vs Phase B at 390 dark (honest, not uniform): Home words
  −27%, Plans −22%, Active −9%, Progress +64% (added explicit labels/
  interpretation); rendered-border count −37% Home, −30% Progress, −32% Plans,
  −10% Active. Cards 6→5 Home, 5→4 Plans. See
  [VERIFICATION.md](VERIFICATION.md) and delivery critique.

## 3. Mobile Home hierarchy (mandatory)

Order on phones:

1. Compact date + greeting header (no separate hero/chrome padding).
2. Compact readiness card: score + status label, plain-English interpretation,
   `Why this?` and `Recovery` links. Supporting sleep/HRV/RHR/load metrics are
   hidden in compact/Auto-mobile and shown when expanded (or on ≥760px
   container in Auto). No wearable/new athlete states show an explicit honest
   prompt and never fabricate a score.
3. Active-session card when a draft exists (takes precedence over Today):
   Continue/Review primary, elapsed/sets summary and Discard draft with confirm.
4. Today card: session title, week/phase chip, meta, short intro, flag where
   relevant, primary action (`Start workout`, `Start lighter session`, `Resume
   workout`, `Review session`, `View plan`, `Browse programs` depending on
   state) plus preview/menu icon buttons. Completed/rest/empty states replace
   the Start button with the appropriate next action.
5. This week strip with seven day tiles and status icons/labels; short labels
   remain legible at 320 (e.g. Hybrid).
6. Coaching card: one recommendation, concise rationale, one link.
7. Recovery details card (compact 4-metric grid + recovery/check-in links).
8. Performance card: up to four user-selected metrics with sparklines.
9. Recent activity + recent records.
10. Quiet footer with Customise Home link.

Breakpoints: single column <980px container; at ≥760px container the readiness
supporting metrics appear in Auto, week labels expand and performance grid uses
4 columns. At ≥980px container two-column grid: readiness/week/recent left;
today/coaching/recovery/performance right; active card and headers span both.

Mandatory action visibility: primary Start/Resume/Review action measured inside
the `.pf-scroll` viewport between top bar and bottom dock at 360×800, 390×844,
412×915, 430×932 and 320×568 for populated, low readiness, no wearable,
incomplete programme, rest, completed, empty and active states (40 geometry
checks). At 320 the logger/primary action remains above the fold; secondary
content scrolls.

Athlete states represented: populated, empty, rest, deload, missed, returning,
active, low readiness, no wearable, completed, incomplete programme.

## 4. Active workout logger

- Top bar: back (leave confirm), session title/week, pause, Finish. On short
  screens (`max-height: 640px`) the status line hides and padding condenses; at
  keyboard-open the status hides, rail hides and ledger/notes hide.
- Exercise header: eyebrow/name/equipment, info + options actions; concise flags
  (Tempo, Drop set, AMRAP, Bodyweight/Assisted, Timed hold, Superset rest).
- Previous/suggested: two target tiles at normal heights; compact single-line
  target summary on short/keyboard views.
- Inputs: large weight/assist/added-load and reps/duration fields, numeric
  inputmode, decimal step 0.5; unilateral shows independent Left/Right
  fieldsets with Next/Done status and independent completion; timed uses
  Seconds; AMRAP/drop labels appear in field labels.
- Tools: Repeat set N (when prior complete), Plates, Exercise note.
- Effort: five RIR buttons (4–0) or five RPE buttons (10–6) or optional six
  choices (—, 4–0); RIR 0 / no effort recorded preserved in ledger.
- Primary Log set button 52px high, sticky rest bar below; on short screens the
  button remains visible. Double-click detail>1 is ignored; logging is guarded
  by current state; immediate Undo toast (pointer-events enabled action) restores
  snapshot; edit-set sheet allows weight/reps edit or skip with confirmation.
- Set ledger: warm-up row, completed/current/next/planned/skipped rows, decimal
  weights, effort and status; tap completed set to edit.
- Coach notes/cues collapsible; session note via menu; plate calculator,
  substitution picker (uses synthetic exercise library), pause/resume, leave
  draft keeps state (Home shows Continue), finish early confirm and post-save
  Undo to review.
- Extended prototype scenarios: normal, long 8, long 12, superset, unilateral,
  bodyweight, RPE, drop, AMRAP, assisted, timed, tempo, paused, all completed,
  edited/skipped, focus mode.

Production requirements (not implemented in prototype): durable autosave,
process-death/relaunch recovery, leave-draft persistence across app restarts,
native Back integration, rest timer reliability/foreground notifications, and
explicit double-submit dedupe at storage layer.

## 5. Progress

Layout: compact page head with History/Recovery; period row with exact labels
`7D`, `30D`, `3M`, `1Y`, `All`, `Custom` (default `30D`, internal legacy 4W/12W/
6M mapping retained in production); headline metric tiles (Strength, Volume,
Running, Recovery, Training load, Bodyweight, Conditioning) selectable and
showing latest value; primary chart card immediately below with metric title,
large latest value, delta over period, prior-period comparison, interpretation
sentence, chart/readout and pinned exercises. Supporting metric cards (running
mileage, recovery/sleep/load, conditioning) sit below; muscle load, personal
records table (strength/running tabs, estimates labelled), endurance bars,
effort summary, analytics tool links (Measurements, Weekly review, Projections,
Set effort), recent sessions and history link retained.

Semantics preserved: estimates labelled; missing conditioning shows explicit
no-data empty state with back to Strength; empty athlete sees no invented chart
or records; custom range sheet applies a synthetic preview range only in the
prototype; all production analytics semantics are unchanged.

## 6. Plans and programme editor

Plans: compact programme card with icon, active programme/week/phase eyebrow,
name, goal, weeks/routine count, Edit programme/Switch/more; progression
timeline rail with 8 week nodes fully visible at 390 (no clipping, no scrollbar
needed for ≤8), phase summary chips with current/deload states, progression
sentence, explicit Earlier/Later controls when >8 weeks and horizontal scroll
with min-width per week; schedule card week/month toggle with selected day
highlight and moved markers; selected day panel with primary start/preview and
Reschedule + edit schedule link; insight card with adherence, streak, weekly
completion, milestones.

Program editor tabs: Programme (name, goal, description, total duration stepper,
phase list with name/week stepper/remove/add, timeline preview), Schedule (all 7
days selectable routine or Rest, edit routine shortcut), Routines (master list
with favourite/order/select + detail panel: name, discipline, description, add
exercise picker with search, exercise rows with order/remove/sets/reps/effort
mode & target/rest/superset/tempo/substitute, duplicate/new/remove routine),
Progression (rule mode, load increment, description, deload every weeks, load
reduction %, sets removed, deload mode). Header has Discard (confirm if dirty)
and Save changes (validates name; commits in-memory copy and updates Plans).
Existing production editor capabilities remain represented; prototype does not
persist to storage.

## 7. Personalisation and seasonal integration

See [PERSONALISATION_SPEC.md](PERSONALISATION_SPEC.md) and
[SEASONAL_ARCHITECTURE.md](SEASONAL_ARCHITECTURE.md). New screens use the same
page head, card surfaces, 44px controls, segmented controls, switches and
bottom sheets/menus. Appearance screen has live preview, mode segmented radio
group, surface style, 13 swatch buttons (12 named + Custom), custom colour
sheet, links to App icon/Seasonal/Customise Home and reset.

## 8. Desktop, tablet and accessibility

- Desktop: sidebar 236px expanded (collapsed rail status preserved), max content
  1460px, approved two-column Home/Progress/Plans/appearance grids; 1440×900
  and 1920×1080 checked.
- Tablet 768×1024: Home single column (readability over cramped two columns),
  metrics/performance 4-col grids, Plans/appearance responsive; no overflow.
- Focus rings: 3px focus token with offset on buttons/swatches/links; 44px
  targets on primary/secondary, icon buttons, day tiles, options and setting rows.
- Semantic status always includes icon + text; colour never sole carrier.
- Reduced motion disables snowfall transitions/animations and keeps static
  low-opacity seasonal marks; high-contrast appearance variants use derived
  readable tokens.
- No horizontal page overflow allowed at 320/360/390/412/430/768/1024/1440/1920
  in covered screens (tables/timeline/charts scroll only inside their own
  wrappers).
