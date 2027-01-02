# 08 — M2: Desktop and tablet experience

*Status: proposed. Prototype evidence: `03-desktop-dashboard-*`,
`04-desktop-calendar-*`, `05-desktop-editor-*`, `11-weekly-review-*`,
`12-server-setup-*`, `13-sync-*`, `14-conflict-*`, `16-navigation-*`,
`alt-desktop-food-*`, `comparison-responsive-dashboard.png`; interactive routes
`#/desktop`, `#/calendar`, `#/editor`, `#/weekly-review`, `#/desktop-food`.*

## 1. Objective

Desktop and tablet must feel deliberately designed for large screens while
retaining full feature parity and the best mobile workout logging. The
existing app is a 600 px mobile column plus a wide Analytics/New-dashboard
sheet; M2 adds a real desktop shell, desktop-native planning surfaces and
comfortable tablet layouts without creating a second application or duplicated
data owners.

## 2. Responsive shell

| Viewport | Shell | Navigation | Content |
| --- | --- | --- | --- |
| ≤899 px | Mobile app shell | New five-item default (Home | Train | History | Analytics | Plans) or optional four-item mode; Classic four-item preserved; required safe areas; desktop routes collapse to top bar | Single column; existing mobile layout unchanged |
| 768–899 tablet | Tablet enhancement of mobile shell | Bottom dock retained; optional top-level segmented links for desktop-style views | Wider cards, 2-column where meaningful (dashboard/analytics); 44 px targets; no desktop-only hover requirement |
| 900–1279 | Desktop shell: compact persistent sidebar | Grouped Train/Fuel/Coach links; footer sync/server/settings; collapsible | 12-col grid; 8/4, 6/6, 12 spans; calendar side panel stacks under at <1100; editor adapted |
| 1280–1919 | Desktop shell: full sidebar | Full labels/current status | Dashboard 1440 reference; calendar 7-col + day detail; editor 3 panes; food diary 2-pane; coaching review 2-col |
| ≥1920 | Desktop shell, bounded content | Persistent sidebar | Content max-width ~1680 px; no stretched text/cards; extra width used for charts/columns not emptiness |
| 2560 | Desktop shell, bounded centered | Persistent sidebar | Generous outer margins; readable line lengths; same information architecture |

Prototype shell specifics:

- Sidebar width 15rem (~240 px) at full, 13rem at ≤1024; brand/version chip top,
  middle groups scroll if needed, sync status card + Server setup/Sync links at
  bottom; current item highlighted with `aria-current`.
- At ≤900 px sidebar hidden; compact top bar with brand, date chip, page title,
  actions, sync chip, avatar.
- At 200% root text the prototype collapses grid/all multi-pane layouts to a
  single column and hides the sidebar in favour of the compact top bar; the
  production implementation should provide an accessible sidebar drawer/toggle
  and keep all content reachable.
- `main.desk-content` has `max-width: 1680px; margin-inline:auto;` with 12-col
  grid and `min-width:0` on all grid children to prevent overflow.

## 3. Surfaces

### 3.1 Desktop athlete dashboard (`#/desktop` / Home desktop)

Reference composition at 1440:

1. Topbar: eyebrow (“Monday 4 January · Week 4 of 8 · Build”), title (“Good
   morning, Avery”), date chip, New session, sync chip, avatar.
2. **Today decision hero (span 8):** modality/status chips, `Upper A` display
   title, concise description, primary `Start workout`, secondary
   Calendar/Coaching links, meta chips (duration/exercises/key prescription).
   Today decision remains above metrics; no wall of cards first.
3. **Readiness panel (span 4):** ring score, confidence, 28-day baseline,
   sleep/RHR/HRV, missing signal, limiting signal; honest gaps. At 200% the ring
   stacks above details.
4. **Training week (span 8):** 7 day columns with modality-coloured session
   rows, durations/planned state, Full calendar link.
5. **Nutrition today (span 4, only when Nutrition enabled):** remaining
   kcal/kJ, energy bar, protein/carbs/fat, logged meal count/missing meal note,
   Diary link.
6. **Bench estimated 1RM (span 5):** labelled estimated e1RM sparkline, last
   session, next rule; links to strength analytics.
7. **Training load (span 4):** rated load, time, modality split (strength/
   running/conditioning), unrated caveat; links to Recovery & load.
8. **Bodyweight (span 3):** 7-day average, 30-day change, sparkline, observed
   vs goal note, no tissue prediction.
9. **Quick actions (span 12):** Log food, Weigh in, Weekly review, Edit
   programme, Sync status.

At 1024 the 8/4 rows may become 12 or 6/6 appropriately; at tablet 768 all
panels stack or pair carefully. At 1920/2560 the dashboard stays bounded and
quiet (verified captures).

### 3.2 Desktop training calendar (`#/calendar`)

- 7-column Monday–Sunday grid with date number, today accent, modality-coloured
  border + session title/time/duration/domain; drag grip. The prototype uses
  button-like day cells for selection + `Move` action for accessibility.
- Filters: All / Strength / Endurance / Conditioning / Recovery; selecting
  filter narrows columns without losing planned schedule context (live in
  prototype).
- Selected day detail panel: session type/status, title, focus summary,
  time/duration/load, Open session / Move / Copy actions.
- Sidebar: month overview with today/plan indicators, modality legend, planning
  note linking weekly review.
- **Implementation requirements:** drag-and-drop reorder/move via pointer AND
  keyboard/button Move/Copy/Add sheet; all moves go through existing
  `js/schedule/week.js`/`js/programs/editor-model.js` mutation owners and Undo;
  no direct state writes from drag handlers; same dated/session identities as
  mobile Plans/History; no duplicate calendar data.
- Week navigation (previous/next/today) preserves selected day/range; 200%
  reflows grid to 1 column (prototype) or horizontally-contained accessible day
  list.

### 3.3 Desktop workout & programme editor (`#/editor`)

- Three panes: **Plan weeks** (8-week block with phase/current marker,
  progression summary), **Week days** (Mon–Sun with titles/optional/rest),
  **Day editor** (selected day title/focus/duration/status; exercise rows with
  drag grip, name/meta, sets, reps, target load; add exercise; substitute;
  save/discard toolbar; progression box and snapshot protection note).
- Prototype transaction: edits create an unsaved draft badge; Save commits and
  announces; Discard restores last saved draft; add/remove exercise works.
  Production must reuse existing programme-editor draft/preview/confirm/
  recovery transaction (`js/program_builder.js`, `js/programs/editor/*`,
  `js/prescription/*`) rather than creating a second editor model.
- Keyboard: standard form/tab order, 44 px controls, drag grip + existing
  accessible reorder buttons, `Ctrl/Cmd+S` save, `Esc` cancels/discards with
  confirmation if dirty; no drag-only reorder; validation inline at fields.
- Changing weeks/days with unsaved changes prompts/retains draft per existing
  recovery rules. Active session snapshot unaffected; editing never rewrites an
  in-progress or completed workout.

### 3.4 Desktop History (master/detail) — proposed implementation

Prototype scope covered Navigation IA and History preservation but did not produce
a dedicated History screenshot; the design requirement is explicit:

- Left list (or grouped by date) with source/domain filters, search, date range,
  same identity rows as mobile; right detail pane for selected record with
  provenance, sets/stats/map/notes, quiet actions (Repeat/Share/Edit/`•••`).
- At <1100 detail opens full-width/drawer like existing drill-down; Back returns
  to list scroll/focus. Same Activity detail renderer/model; no second History
  route.
- Selection persists in URL/back stack; deleting+Undo updates both panes.

### 3.5 Desktop Analytics / Progress

- Larger charts using existing 12-col responsive grid (e.g. weight/main chart
  span 8 + side stats span 4), side-by-side period comparisons using existing
  comparison owners, persistent nine-area category segmented bar at ≥900 (already
  shipped), larger chart height/readouts, table disclosures remain scrollable.
- Keep one range control/state and existing deep links; no new chart library.
- Nutrition insights uses the same desktop analytics composition (prototype
  `#/nutrition-analytics` at 1440 and mobile 390).

### 3.6 Desktop nutrition diary (`#/desktop-food`)

- Two-pane: main meal-group panels (Breakfast/Lunch/Dinner/Snacks) with entry
  rows, source chips, macros, remove, add food; right rail summary (remaining
  energy, progress, macro bars, fibre, water with +/-), one-tap favourites,
  Coach note, Add food quick action.
- Energy unit kcal/kJ toggle in toolbar; Copy day; quick calories; date nav.
- Same `state.nutrition` and pure totals as mobile diary; desktop layout just
  presents same components in columns; at ≤900 collapses to single column.

### 3.7 Desktop coaching & weekly review (`#/weekly-review`)

- Header summary hero (span 8) + data coverage panel (span 4): completion,
  rated load, modality chips, data coverage/missing.
- Suggestions column (span 7) with evidence/confidence/missing/alternatives/
  actions; right rail (span 5): completion stats, 4-week load chart, strength/
  running progress signals, next week glance.
- Expand/collapse suggestions at 200%; accepted state clearly “preview only” +
  Undo; no auto-apply.
- Daily coaching remains a mobile-first focused page (`#/coaching`) and can be
  presented as a narrow column/panel on desktop without becoming a dashboard
  card wall.

### 3.8 Desktop self-host/sync surfaces

Server setup, sync status, device pairing and conflict resolution are designed
as desktop pages (`#/server`, `#/sync`, `#/conflicts`) and reflow on mobile;
they are documented in [12-self-hosting-and-sync-architecture.md](12-self-hosting-and-sync-architecture.md).
No server/sync controls appear during active workouts.

## 4. Desktop interaction model

| Input | Expected behaviour |
| --- | --- |
| Pointer/mouse | Standard hover/focus states; visible affordances; no tiny <44 px targets; drag-and-drop has click/button alternative; right-click shortcuts optional and never required |
| Trackpad scroll | Natural page scroll; no nested scroll traps; side panes scroll independently only when bounded and with keyboard reach/focus containment; sticky headers/sidebar do not obscure focused content |
| Keyboard | Full tab order; skip link; Enter/Space activate; Esc closes sheet/dialog/returns focus; arrow keys on segmented controls/calendar day grid/menus; visible 2 px focus ring; `Alt+1..5` destinations (matching the five-item default; four-item/Classic map their visible slots), `/` search focus outside inputs, `[`/`]` week/day nav, `Ctrl/Cmd+S` save draft, `?` shortcut sheet (proposed; verify no conflict with browser/screen-reader and list in help) |
| Resizable panels (optional gate D18) | Bounded min/max, persisted visibility/width in device-local settings, keyboard resize separator, reset layout, no horizontal overflow at 200% |
| Clipboard/share | Copy workout/programme JSON/recipes if existing share owners allow; no silent remote upload; controls labelled |
| Hover dependency | No information/action exists only on hover; tooltips supplement accessible names |

## 5. Performance and large-data requirements

- Desktop views must not increase DOM nodes with history length: virtualise/
  paginate History/calendar/analytics tables/library if needed; cap rendered
  rows and page in chunks; dashboard/analytics view-models cache by state
  revision (existing `js/dashboard/cache-keys.js` pattern) and remain lazy for
  inactive views.
- Calendar/diary rendering must use dated indexes/range models; avoid scanning
  all years per render for one week/day.
- Charts use shared SVG helpers with bounded point density (aggregate or sample
  with explicit indication for multi-year ranges; no silent misleading
  smoothing).
- Editor/calendar drag interactions use pointer events with requestAnimationFrame
  and commit once on drop; avoid localStorage writes per move (draft commit).
- Target measured budgets are in [14-performance-and-storage-budgets.md](14-performance-and-storage-budgets.md);
  M2 must add a multi-year performance baseline (5 years training + nutrition)
  and keep existing `performance-baseline.mjs` assertions green.

## 6. Tablet and landscape Android specifics

- Tablet 768: sidebar hidden, top bar compact; dashboard cards stack or 2-col;
  calendar day grid may use 4/2 columns (prototype) or a 7-day horizontal
  scroll? Avoid horizontal page overflow; accessible week/list view is
  acceptable. Touch targets ≥44 px; no hover-only affordances.
- Landscape phone/tablet (e.g. 844×390): active workout cockpit must keep
  inputs visible above keyboard/IME and not behind dock/safe areas; settings
  sheets use modal scroll; short-height layouts avoid fixed elements covering
  content; test real Android rotation/IME on device.
- Split-screen/ChromeOS/foldable widths: responsive reflow at 600–900 px, state
  preserved across resize, no layout breakpoint state stored as data.

## 7. M2 acceptance criteria

- **AC-M2-1:** All existing mobile destinations, logging, rest, receipt,
  History, Progress, Plans, Settings, imports/backups and Android behaviour
  remain green at mobile widths; desktop shell adds navigation without changing
  canonical owners/routes or creating duplicate data.
- **AC-M2-2:** Dashboard/calendar/editor/food/review/sync pages render with no
  document horizontal scroll, clipped controls or <44 px targets at 320, 360,
  390, 412, 768, 1024, 1280, 1440, 1920, 2560 px and at 200% text/Light/AMOLED
  (prototype achieved 0 failures across 399 renders with the R4 stronger detector; production browser checks
  must verify its real shell).
- **AC-M2-3:** Desktop sidebar collapses at <900 px; active workout focus mode
  hides sidebar and Fuel/Coach/server controls; leaving restores previous
  layout/scroll/focus; Android Back/rotation/IME verified.
- **AC-M2-4:** Calendar move/copy/add and editor edit/save/discard operate
  through existing canonical mutation owners with Undo/validation; drag has
  keyboard/button alternative; unsaved editor changes guard navigation; active/
  completed sessions unaffected.
- **AC-M2-5:** Desktop History uses same exact records/master-detail with deep
  links; Analytics uses shared charts/range model with text alternatives;
  desktop food uses same nutrition totals as mobile.
- **AC-M2-6:** Performance evidence on 5-year dataset (training + nutrition):
  DOM bounded, route switch/dashboard/calendar render within agreed budgets,
  no regression in existing baseline; no new runtime dependency/framework.
- **AC-M2-7:** Screenshots inspected at all required widths/themes/states and
  committed with owner review; desktop keyboard/shortcut help and accessibility
  checks pass; physical Android landscape/tablet check where applicable.
