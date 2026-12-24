# Studio 2.0 — responsive architecture and intentional differences

One application, one DOM, one `appState`, one navigation registry. Mobile, tablet,
laptop, desktop and ultrawide use the same components; layout, navigation
presentation and pane placement adapt at content/width breakpoints without
loading a second app, rewriting state or losing in-progress input.

## 1. Breakpoint model

| Effective width | Shell | Content architecture |
|---|---|---|
| `< 600px` (320, 360, 390, 412, 430 phones) | Bottom `bottom-nav` (4 destinations) with safe-area inset; desktop-only brand/section/secondary/collapse affordances hidden. | Single-column editorial flow; 16px gutter (fluid); stacked sheets from bottom; day/week rails scroll inside their own masked container when 7×44px cannot fit (320px); tap/input targets ≥44×44px (primary CTAs 48–52px). |
| `600–759px` (large phone/small foldable) | Bottom nav remains; centered dialogs/sheets up to 620px wide; 2-column onboarding choices. | Wider forms/menus, no forced desktop sidebar. |
| `760–999px` (tablet portrait 768/820) | Same `nav.bottom-nav` becomes a fixed **88px left icon rail** with labels, active tint + bar; content gets left clearance; secondary Settings/Help move into the rail footer (no duplicate bottom bar). Settings opens with an 84px category icon rail. | Home remains single/two-lane readable with tablet spacing; Train landing stacks session + aside/session cards with two-column tail; Library grid 2 columns; History still list → detail; sheets become centered panels (max 640px / 84dvh). |
| `1000–1119px` (tablet landscape 1024/1180, small landscape) | 88px icon rail. | Home becomes a two-column dashboard (decision/recovery/week | modules); Train landing two columns; Progress hub becomes 2-column band grid; History still list → detail; Library grid 3 columns; sheets centered panels. |
| `1120–1439px` (laptop/desktop 1280/1366/1440) | **232px persistent desktop sidebar** with OpenHybrid wordmark, “Training” and “App” sections, 4 primary destinations, Settings/Help & support secondary actions and Collapse control. Collapsing yields an 84px icon rail (`html.studio-nav-collapsed`). Settings overlay uses a 232px labelled category sidebar. | Bounded canvas (1280–1400px) centered with generous gutters. Home two-column editorial dashboard. Train landing two columns. Active workout becomes exercise rail (224px) | central set logging (up to 840–900px); Session Overview remains below/available until ultrawide. Plans/editor/calendar use wide canvas/7-day week grid/multi-column cards; Progress uses 2-column analytics bands with full-width wide bands; History uses **master-detail** (360px persistent list | open record); Library uses **master-detail** (356px persistent list | detail); technique guide docks as right side panel; Settings uses category rail + readable 860px content column. |
| `1440–1759px` (large desktop 1440/1536) | 232px sidebar, bounded 1400px canvas. | More breathing room; Progress hub expands to 3-column band grid with wide bands spanning; Library 4-column grid on list view; Plans cards 4 columns; Home/Editor/History measure expands; workout central column grows but remains single logging + left rail. |
| `1760–2399px` (desktop 1920) | 232px sidebar + 1640px bounded canvas. | Active workout adds a **sticky right Session Overview/context rail** (260–320px) alongside exercise navigator + central logging (236px | 900px | 320px), so progression/notes/watch import/context is visible while training. History master list widens to 400px; Library stays master-detail; Settings measure grows to 980px. |
| `≥ 2400px` (2560/3440 ultrawide) | Sidebar/rail stay attached at outer viewport edge while content is centered and bounded (1880px max, analytics 1720px, reading 1120px). | No stretched mobile strips, charts and tables expand within max measures; home modules/sections keep readable line length; library grid up to 5 columns. |
| 125% / 150% / 200% browser zoom | Effective CSS viewport shrinks (1280→1024/853/640; 1920→1536/1280/960). | The same breakpoints take over intentionally: zooming a desktop window can collapse to tablet rail or mobile nav, center panels and stack columns rather than clipping. 200% browser text (`html { font-size: 32px }`) is audited separately on Home, active workout, Library detail, History detail and Settings. |

Container queries and `:has()` are used only as progressive enhancements within
this same CSS layer (for example the existing Home week container and the
`#view-workout:has(#trainExerciseScreen:not([hidden]))` library master-detail
grid); base layouts remain width/breakpoint-driven.

## 2. Required viewport matrix

`scripts/studio-2-capture.mjs --matrix` audits this exact list (plus zoom
entries simulated as effective CSS viewport sizes) and writes
`evidence/responsive-matrix-after.json`:

| Group | Viewports |
|---|---|
| Phones | `320×568`, `360×800`, `390×844`, `412×915`, `430×932` |
| Large phone / foldable | `600×960` |
| Tablets | `768×1024`, `820×1180`, `1024×768`, `1024×1366`, `1180×820` |
| Intermediate widths | `900×900`, `1100×800`, `1320×900`, `1600×900` |
| Laptops / desktops | `1280×720`, `1366×768`, `1366×1024`, `1440×900`, `1536×864`, `1920×1080` |
| Ultrawide | `2560×1440`, `3440×1440` |
| Browser zoom | `1280×720` at 125% (`1024×576`), 150% (`853×480`), 200% (`640×360`); `1920×1080` at 125% (`1536×864`), 150% (`1280×720`), 200% (`960×540`) |
| 200% text reflow | 390×1200 CSS px with 32px root font on Home, active workout, Library detail, History detail, Settings |

Every row records page/screen horizontal overflow, visible sub-44px targets,
shell geometry (bottom vs rail vs sidebar, brand/collapse visibility), settings
rail visibility, master-detail pane visibility, active overlays and page errors.
Dedicated responsive screenshots are saved in `screenshots/after/responsive/`
(Home at every required viewport in light/dark + key surfaces at shell
breakpoints). The visual gallery pairs before/after screenshots for core
surfaces at phone/tablet/desktop/ultrawide scales.

## 3. State continuity across resize, rotation and zoom

- Layout changes are CSS-only except two deliberate responsive face rules:
  - `applyTrainFace()` shows the library master face alongside an open exercise
    detail only when `matchMedia('(min-width: 1120px)')` matches; a media-query
    listener re-applies the face state on crossing the breakpoint, so resizing
    from desktop to phone hides the master and keeps the open detail, and
    resizing back shows it again without resetting filters or detail tab.
  - The History master pane is a CSS-displayed persistent list populated from
    the current filter/search state and current record; crossing below 1120px
    hides it and leaves the record view unchanged (and vice versa). Selecting
    another master row swaps the record in place without adding navigation
    steps; Back returns to the list.
- Active workout: exercise rail, central set inputs, sticky rest pill and
  overview are the same DOM nodes across breakpoints. Resizing/viewport rotation
  does not remount the workout, reset draft sets, lose focus/typed input, close
  an open sheet, duplicate actions or change the prescription. The focused
  resize/rotation check (`scripts/studio-2-resize-check.mjs`, evidence in
  `evidence/resize-continuity.txt`) types `88.5` into the first weight input and
  verifies it plus the exercise/rail counts and single active cockpit survive
  1280×900 → 390×844 → 844×390 rotation → 768×1024 → 1920×1080 → 1280×900.
- Sheets/dialogs remain mounted while resizing; their positioning changes from
  bottom sheet to centered panel/docked panel via CSS. Modal stack/focus
  restoration is unchanged.
- The sidebar collapse is an ephemeral DOM class (`html.studio-nav-collapsed`) —
  intentionally **not persisted** (no new storage field/schema migration).
- No hidden duplicate application tree: the same `nav.bottom-nav`,
  `#settingsDesktopRail`, `#activitiesMaster` and `#trainLibraryScreen` nodes
  serve both layouts (or are hidden with CSS at widths where they do not
  apply). `#activitiesMaster` and desktop-only shell decorations are CSS-hidden
  below their breakpoint.

## 4. Intentional mobile / tablet / desktop differences

| Area | Mobile | Tablet | Desktop / wide |
|---|---|---|---|
| Navigation | Bottom bar | Left icon rail (same DOM) | Expanded/collapsible sidebar with brand + secondary links |
| Home | Vertical single decision-first flow | Same flow with roomier modules; tail splits into 2 columns | 2-column editorial dashboard; bounded canvas |
| Train | Session-first stack | Session + aside/tail grids | Same, with wider canvas and no duplicate landing |
| Active workout | Sticky top stats + horizontal day pills + single logging column; horizontal exercise rail chips | Exercise rail row above cards; roomier cards; rest pill centered | Sticky left exercise navigator, central logging, right overview at wide; rest pill sticky in logging column |
| Progress | Stacked bands/charts/segmented controls | 2-column band grid (≥1000px) | 2/3-column analytics grid and wider charts/tables |
| Plans | Stacked cards/rows | Wider cards, 2–3 columns | Wide home/detail/editor/calendar, 7-day week grid, multi-column cards |
| History | Full-screen list → record | Wider list → record | Persistent master list + detail; switching records in place |
| Library | List → pushed detail | 2–3 column grid → pushed detail | Persistent master list + detail side-by-side; technique modal docks right |
| Settings | Directory → pushed category page | Category icon rail + content | Labelled category sidebar + readable content column |
| Sheets/dialogs | Bottom sheet / full-screen dialog | Centered width-bounded panel/dialog | Centered or docked side panel with same focus/Escape/Back contract |
| Target sizes | 44px minimum, primary 48–52px | Same | Same (mouse does not shrink targets) |

These differences are deliberate hierarchy/responsiveness choices, not separate
features or a competing product layout. The visual language (tokens, typography,
flat surfaces, teal primary action, icon set) is identical at every size.

## 5. Interaction / keyboard / resize checks

- Focus-visible ring on every control; dialogs trap focus, close on Escape and
  restore focus; History uses Back/close to return to prior list or detail.
- Desktop sidebar collapse toggles with Enter/Space, updates
  `aria-expanded`/label/title and does not change stored data; tab order follows
  the visible sidebar then content.
- Charts keep arrow-key period inspection; sheet controls are native buttons /
  inputs; no drag-only action exists in the programme builder or weekday
  navigation (drag handles are supplementary; explicit buttons provide the
  same move/swap/duplicate/remove operations).
- Resize/rotation/zoom does not close open overlays, drop unsaved input, lose
  active workout sets/rest timer, duplicate controls or change prescriptions;
  session recovery remains governed by the existing draft persistence code.
- Reduced motion disables shell/sheet transitions and animations; contrast and
  focus colours come from theme tokens in both light and Studio dark.
