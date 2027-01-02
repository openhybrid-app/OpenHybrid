# 05 — Navigation and discoverability

*Related visual evidence: [gallery/index.html#concept-16](gallery/index.html#concept-16)
and `16-navigation-*`, `16-navigation-concept-b-*`,
`16-navigation-concept-c-*` captures; live interactive page
`prototypes/prototype.html#/navigation`.*

## 1. Navigation requirements and constraints

Non-negotiable for 0.43.0:

1. **Mobile workout logging remains the highest-priority interaction.** No
   nutrition, coaching or server control may appear inside or interrupt the
   active workout cockpit, rest timer, set input, finish review or saved
   receipt.
2. **Four bottom destinations stay** Home / Train / Progress / Plans under the
   recommended direction. History stays the exact-record destination (reached
   from Home/Train/Progress/desktop sidebar; not a new bottom tab). Settings is
   the Home gear. No fifth tab, no settings tab, no nested bottom bar.
3. **No orphan destinations or dead controls.** Every new surface is declared
   in `js/navigation/destinations.js` with parent, back behaviour, module gate
   and owner, and every new `data-action` in the intent registry. Existing 140
   destinations and 552 intents stay reachable.
4. **Progressive disclosure, not a settings maze.** New capabilities appear
   where the athlete needs them, with one canonical Settings entry for
   configuration and search (including synonyms) to reach the exact row/anchor.
5. **Module enablement changes presentation, never data.** Disabling Nutrition
   hides its Home card/quick action/Progress band/sidebar links but preserves
   stored diary/recipes/targets and deep links remain safe (module guard).
   Server sync absent/unconfigured is the default and silent.
6. **Android/system Back and browser Back/Forward** must keep working across
   new pushed screens/sheets; focus returns to the triggering control; scroll
   position survives re-render where relevant.
7. **200% text / 320 px** must not clip labels or overflow. The prototype
   sweep measured every route at those sizes; the implementation must repeat it
   with the full app shell.

## 2. Three mobile navigation concepts (owner decision D1)

### Concept A — Four destinations + contextual modules **(recommended)**

- **Dock remains** Home · Train · Progress · Plans (exactly as 0.42.1).
- **Nutrition (Fuel)** is a pushed module:
  - Home shows a **Fuel** card only when Nutrition is enabled: remaining energy,
    three macro bars, logged meals count, “Open diary” and “Log food”.
  - Home quick actions include **Log food** when enabled (existing weigh-in,
    check-in, empty workout actions remain).
  - Progress adds a **Nutrition** band (when enabled) linking to insights and
    diary.
  - Settings → Training/Fuel leaf contains module toggle, targets, meal groups,
    energy unit, online-lookup consent.
  - Desktop sidebar exposes **Fuel → Food diary / Nutrition insights / Recipes**
    directly (one click).
- **Coaching (Coach)** is a lens over existing data, always available:
  - Home Coach note appears below Fuel/Today when there is a recommendation
    worth showing; if no recommendation, it stays quiet rather than showing a
    fake card.
  - Progress review/insight surfaces link to Daily coaching/Weekly review.
  - Desktop sidebar exposes **Coach → Daily coaching / Weekly review** directly.
  - Settings → Training/Coach leaf holds presentation prefs and decision reset.
- **Sync/server** is invisible until configured:
  - Header shows a quiet sync status chip only after pairing/connecting.
  - Configuration lives in Settings → Data & privacy → Self-hosted server &
    sync; conflict review is reachable from the sync status chip/screen and has
    a small unresolved indicator (never a blocking modal).
- **Tap paths (from Home):** Food diary = 1 tap (Fuel card/Log food); Daily
  coaching = 1 tap (Coach note) or 2 via Progress; Weekly review = 2 from Home
  Coach note (or 1 from desktop sidebar); Sync status = header chip after
  setup; Server setup = Settings → Data & privacy (2 taps) or desktop sidebar.
- **Why recommended:** preserves workout-first loop and 320 px dock breathing
  room; matches OpenHybrid’s local-first optional-module philosophy; zero
  learning cost for existing users; discoverable once modules are on; desktop
  gets direct access without compromising mobile.

### Concept B — Five destinations adding Fuel

- Dock: Home · Train · **Food** · Progress · Plans; Coach remains contextual.
- **Pros:** daily food logging one tap from anywhere; clear mental model for
  nutrition-first users; strong discoverability for food.
- **Cons:** five dock items at 320 px squeeze labels/targets (need careful
  reflow/short labels: Home/Train/Food/Progress/Plans still tight with 200%
  text); makes Food look mandatory even when hidden/off; competes visually with
  Train as the core loop; existing muscle memory changes for all users.
- **Verdict:** acceptable alternative if owner prioritises nutrition-first
  daily logging over the four-destination contract, but not recommended.

### Concept C — Personalised modular dock

- Athlete chooses any four of six destinations (Home, Train, Food, Coach,
  Progress, Plans) to pin in the dock; the rest live under a compact “More”
  entry on Home.
- **Pros:** strongest personalisation; can serve nutrition-only or
  coaching-heavy users perfectly.
- **Cons:** hidden features feel missing; inconsistent instructions/support
  across users; another preference store and sync concern; accessibility/
  discoverability burden; risk of athlete accidentally hiding a core
  destination. Existing rail anchors/first-run expectations break.
- **Verdict:** not recommended for 0.43.0; could be revisited after core
  modules mature if owner still wants it.

**Visual comparison:** `16-navigation-desktop-dark-1440.png` (A selected),
`16-navigation-concept-b-dark-1440.png`, `16-navigation-concept-c-dark-1440.png`.
A/B/C selector is interactive on `#/navigation`.

## 3. Desktop navigation concept

- **Persistent left sidebar ≥900 px** (recommended), 240 px at ≥1280, ~200 px
  compact at 1024, collapsible for focus/tablet; brand+version chip top, grouped
  links matching mobile owners; footer sync status/Server setup.
- At <900 px the sidebar collapses to the existing mobile top bar + bottom dock
  (or compact top bar for desktop routes on small viewports in prototype). At
  768 tablet the sidebar collapses and content becomes one/two columns; tablet
  retains touch-sized targets and safe-area handling.
- **Active workout focus mode:** entering the cockpit hides/collapses the
  sidebar and any Fuel/Coach/server chrome; a quiet “back to workout”/Finish
  remains; on exit the previous desktop layout/scroll restores. No
  nutrition/coach/server panel is rendered beside set inputs.
- **Keyboard and pointer model (proposed, implementation verified):**
  - `Tab`/`Shift+Tab` logical order; skip-to-content link; visible 2 px focus
    ring; 44 px targets preserved on desktop (no tiny pointer-only controls).
  - Landmark shortcuts use `Alt`-modifiers or non-character chords to avoid
    conflicting with typing/screen readers: e.g. `Alt+1..4` for Home/Train/
    Progress/Plans, `Alt+F` diary, `Alt+C` daily coaching, `/` focus search
    when not in an input, `[`/`]` previous/next week/day in calendar/review,
    `E` edit selected item in calendar/editor list context, `Ctrl/Cmd+S` save
    draft in editor, `Esc` close sheet/dismiss conflict preview. A “Keyboard
    shortcuts” help sheet is reachable from Settings/About; shortcuts never
    replace visible controls or gesture-free navigation.
  - Drag-and-drop has keyboard/button equivalents (existing 44 px up/down move
    buttons/actions) — never drag-only.
- **Resizable panels (M2 optional):** programme editor week/day columns and
  desktop calendar side panel may persist bounded widths (min 180 px / max 360
  px) via pointer drag and keyboard resize handles with `role="separator"`,
  `aria-valuenow/min/max`; layout resets to defaults; not required on first
  M2 pass if complexity/risk is high (owner decision D18).

## 4. Route and destination map (proposed)

Final route ids to be registered in `js/navigation/destinations.js` during the
owning milestone; conceptual map below (not implemented in M0):

| Surface | Proposed route (illustrative) | Parent / Back | Gate |
| --- | --- | --- | --- |
| Food diary | `#/nutrition` | Home / Progress / desktop sidebar | `nutrition` module |
| Add food search | `#/nutrition/search` (sheet/route) | Food diary | `nutrition` |
| Barcode scan | within search sheet/route | Food search | `nutrition` + camera permission |
| Recipes list/detail/edit | `#/nutrition/recipes`, `#/nutrition/recipes/:id` | Food diary / desktop sidebar | `nutrition` |
| Nutrition insights | `#/nutrition/insights` | Food diary / Progress | `nutrition` |
| Nutrition targets/settings | Settings leaf `#/settings/nutrition` | Settings | `nutrition` (module toggle visible when off) |
| Daily coaching | `#/coach` | Home / Progress / desktop sidebar | none |
| Weekly review | `#/coach/weekly` (or Progress review link for existing reviews) | Coach / Progress | none |
| Coaching settings | Settings leaf `#/settings/coaching` | Settings | none |
| Sync & devices | Settings panel/route `#/settings/data-storage/sync` | Settings → Data & privacy | sync configured |
| Pair device | sheet/route from Sync | Sync & devices | sync configured |
| Conflict review | route/sheet from Sync | Sync & devices | unresolved conflicts only |
| Server setup | within Settings → Data & privacy (expandable setup guide/sheet) | Settings | none (optional) |
| Background editor | `#/settings/appearance/background` | Appearance | none |
| Dashboard presets | sheet/page within Appearance/Customise Home | Appearance | none |

Rules: existing compatibility aliases/legacy hashes remain; no new route may
reuse an existing destination id; module-off routes must show a safe explanation
or redirect to the owning enable row rather than an error/orphan; deep links
carry exact dates/ids; Back restores actual origin, focus and scroll.

## 5. Discoverability content rules

- **Empty/disabled states explain value without nagging.** Disabled Nutrition:
  Settings → Nutrition shows “Food tracking is off. Your training data is
  unchanged. Turn on to log meals, recipes and targets.” Home does not show a
  teaser card (no fake data / no marketing clutter).
- **No false urgency.** Sync pending/conflict chips show counts and last sync
  time; no red badge unless a conflict needs attention/error; no modal on app
  launch for sync.
- **One primary action per screen.** Food diary primary action is Add food (or
  contextual Log food); Today still one Start/Resume/Review; Coaching primary
  action is preview/accept suggestion, secondary dismiss; server wizard one
  Next/Test primary per step.
- **Coach entry only when meaningful.** If no recommendation (insufficient data
  or all dismissed), show quiet state with Weekly review/Settings links rather
  than an invented recommendation or a permanent promo.
- **Search and deep links.** Settings search includes new rows; Progress report
  links and existing deep links keep working; desktop sidebar highlights the
  active owner; mobile back gestures/system Back follow the existing navigation
  history/bookmark rules.

## 6. Acceptance criteria for navigation (implementation gates)

1. All 140 existing destinations and 552 intents remain reachable; new
   destinations/intents declared with parent/gate/owner and probed.
2. Four mobile destinations and existing active-workout dock suppression are
   unchanged; no nutrition/coaching/server control is visible in cockpit/rest/
   finish/receipt.
3. Concept A routes reach Food diary, Coach, Server setup, Sync status and
   Appearance within the documented tap counts from Home; disabled module
   leaves no dead control and no Home card.
4. Active workout on mobile/desktop remains protected during sync conflict,
   coaching acceptance, plan edit, personalisation change or background save;
   Back/notification return restores cockpit with inputs/rest/scroll intact.
5. Desktop sidebar collapses at <900 px; no horizontal overflow at 320–2560 px;
   keyboard reaches every new control; Escape/Back closes sheets; focus returns
   to trigger.
6. 200% text on Home/Food/Coaching/Appearance/Calendar/Editor/Sync/Conflicts has
   no clipped controls or document horizontal scroll (prototype measured 0
   failures across 380 renders; production must verify in its own browser
   checks).
