# 05 — Navigation and discoverability

*M0 review correction R1 applied. Related visual evidence:
[gallery/index.html](gallery/index.html) concepts 16 and the History captures
`16-history-*`, `16-home-four-item-*`; live interactive pages
`prototypes/prototype.html#/navigation` and `#/history`.*

## 1. Navigation requirements and constraints

The owner rejected a four-destination-only recommendation (R1 / D1). The
existing 0.42.1 navigation capabilities are mandatory and preserved:

1. **New experience default is five items:**
   **Home | Train | History | Analytics | Plans**. History is a genuine
   primary destination with persistent navigation, correct Back behaviour,
   search, filters, calendar/list views and exact record details.
2. **The existing reversible four-item option is preserved:** Home | Train |
   Analytics | Plans with a persistent History header/action. It is not
   replaced by a new navigation model.
3. **Classic experience is preserved unchanged:** Home | Train | Progress |
   Plans with the existing History overlay action.
4. **No sixth or seventh permanent mobile tab.** Nutrition and Coach integrate
   contextually through Home (cards/quick actions), Analytics bands/insights,
   Settings, and the desktop navigation. They are never inserted into the
   primary mobile dock.
5. **Mobile workout logging remains the highest-priority interaction.** No
   nutrition, coaching or server control appears inside or interrupts the
   active workout cockpit, rest timer, set input, finish review or receipt.
6. **No orphan destinations or dead controls.** Every new surface is declared
   in `js/navigation/destinations.js` with parent, back behaviour, module gate
   and owner, and every new `data-action` in the intent registry. Existing 140
   destinations and 552 intents remain reachable.
7. **Progressive disclosure, not a settings maze.** New modules appear where
   needed with one canonical Settings entry for configuration and search
   (synonyms, exact rows/anchors). Disabling Nutrition hides its card/quick
   action/band/sidebar links but preserves all stored data; server sync stays
   silent until configured.
8. **Android/system Back and browser Back/Forward** continue to work across
   all pushed screens and sheets; focus returns to the trigger; scroll state
   is preserved where relevant. History detail returns to the list with prior
   search/filter state preserved.
9. **320 px and 200% text** must not clip labels or overflow. The updated
   prototype sweep measures all routes across widths/themes/text scales; the
   production implementation repeats it in the real app shell.

## 2. Three mobile navigation concepts (owner-approved D1 = modified Concept A)

All three concepts preserve the five-item default, optional four-item mode,
Classic behaviour and History as a primary destination. They differ only in how
optional Fuel/Coach surfaces are discovered.

### Concept A — Five-item default + optional four-item + contextual modules **(recommended/approved)**

- **New default dock:** Home · Train · History · Analytics · Plans.
- **Optional four-item mode:** Home · Train · Analytics · Plans with a
  persistent History header action; reversible in Customise/Personalise.
- **Classic:** Home · Train · Progress · Plans + existing History action.
- **Nutrition (Fuel)** is contextual:
  - Home Fuel card (only when Nutrition is enabled) with remaining energy,
    macro bars, logged meals, Open diary/Log food.
  - Home quick action **Log food** when enabled (existing weigh-in/check-in/
    empty-workout/activity actions stay).
  - Analytics (New)/Progress (Classic) adds a **Nutrition** band linking to
    insights and diary when enabled.
  - Settings → Training/Fuel leaf contains module toggle, targets, meal
    groups, energy unit, online-lookup consent.
  - Desktop sidebar exposes **Fuel → Food diary / Nutrition insights / Recipes**
    directly.
- **Coaching (Coach)** is a lens over existing data, always available:
  - Home Coach note appears below Today/Fuel when a meaningful recommendation
    exists; otherwise quiet state without a fake card.
  - Analytics/Progress review/insight surfaces link to Daily coaching and
    Weekly review.
  - Desktop sidebar exposes **Coach → Daily coaching / Weekly review**.
  - Settings leaf holds presentation prefs and decision reset.
- **Sync/server** is invisible until configured:
  - Header sync chip only after pairing/connecting; conflict indicator only
    when unresolved.
  - Configuration in Settings → Data & privacy → Self-hosted server & sync;
    Sync & devices/Conflict review reachable from chip/screen/desktop sidebar.
- **Tap paths from Home:** Food diary = 1 tap (Fuel card/quick action); Daily
  coaching = 1 tap (Coach note) or 2 via Analytics; Weekly review = 2 from Home
  Coach note (1 via desktop sidebar); History = 1 tap in five-item mode /
  persistent header action in four-item; Sync status = header chip when
  configured; Server setup = Settings → Data & privacy (2 taps).
- **Why approved:** preserves every existing navigation capability and user
  muscle memory, keeps History first-class, avoids 320 px dock squeeze or
  sixth tab, and still provides one-tap contextual access to Food/Coach and
  direct desktop navigation.

### Concept B — Five-item default + Home module hub

- Same five-item default, optional four-item mode, Classic and History.
- Optional Fuel and Coach entry points grouped into a single quiet
  **Modules** area on Home, with Analytics bands below; Settings remains the
  configuration home.
- **Pros:** one predictable optional-module hub; easier to hide when modules
  are off.
- **Cons:** adds one grouping layer on Home; Analytics-led discovery is less
  direct than Concept A.
- **Verdict:** acceptable alternative; not recommended.

### Concept C — Five-item default + Analytics-led modules

- Same five-item default, optional four-item mode, Classic and History.
- Analytics becomes primary discoverability for nutrition insights and
  coaching review, with single Home quick actions/cards.
- **Pros:** strong link between training data and insights; History/nav
  untouched.
- **Cons:** Food logging feels less connected to daily Home context; depends
  on Analytics discoverability.
- **Verdict:** acceptable alternative; not recommended.

**Visual comparison:** `16-navigation-desktop-dark-1440.png` (A selected),
`16-navigation-concept-b-dark-1440.png`, `16-navigation-concept-c-dark-1440.png`,
`16-history-mobile-dark-390.png`, `16-history-calendar-mobile-dark-390.png`,
`16-history-exact-detail-mobile-dark-390.png`,
`16-home-four-item-mobile-dark-390.png`. A/B/C selector is interactive on
`#/navigation`; the History route and optional four-item mode are interactive in
the prototype.

## 3. History primary destination (R1 proof)

The revised prototype routes include a genuine History destination (`#/history`)
with:

- persistent five-item dock while History and its exact record detail are
  active (History is the active item);
- explicit search input over the same records;
- modality filters (All, Strength, Running, Conditioning, Motorsport, Recovery)
  that preserve selected filter state;
- List/Calendar presentation switch reading the same records;
- exact record detail opened from a row with an explicit **Back to History**
  action restoring the prior search/filter/list state;
- honest provenance/source chips and demonstration that unknown effort is
  shown as unknown, never zero.

In production the route uses the canonical `js/activities.js`/`js/activities/*`
owners and existing History row/detail models; no duplicate History dataset or
second surface is introduced. The prototype is a design representation only.

## 4. Desktop navigation concept

- **Persistent left sidebar ≥900 px** (recommended/approved), 240 px at ≥1280,
  ~200 px compact at 1024, collapsible for focus/tablet; brand+version chip top,
  grouped links matching mobile owners; footer sync status/Server setup.
  Dashboard, Calendar, Plan editor, History, Fuel (Diary/Insights/Recipes) and
  Coach (Daily/Weekly review) are directly reachable.
- At <900 px the sidebar collapses to the existing mobile top bar + bottom dock
  (or compact top bar for desktop routes on small viewports in prototype). At
  768 tablet the sidebar collapses and content becomes one/two columns; touch
  targets and safe-area handling remain.
- **Active workout focus mode:** entering the cockpit hides/collapses the
  sidebar and any Fuel/Coach/server chrome; a quiet “back to workout”/Finish
  remains; on exit the previous desktop layout/scroll restores. No
  nutrition/coach/server panel is rendered beside set inputs.
- **Keyboard and pointer model (proposed, implementation verified):**
  - `Tab`/`Shift+Tab` logical order; skip-to-content; visible 2 px focus ring;
    44 px targets preserved on desktop (no tiny pointer-only controls).
  - Proposed landmarks: `Alt+1..4` destinations, `Alt+F` diary, `Alt+C` daily
    coaching, `/` focus search outside inputs, `[`/`]` week/day navigation in
    calendar/review, `E` edit selected item in list context, `Ctrl/Cmd+S` save
    draft in editor, `Esc` close sheet/dismiss preview. A Keyboard shortcuts
    help sheet is reachable from Settings/About; shortcuts supplement visible,
    gesture-free controls.
  - Drag-and-drop always has keyboard/button equivalents (existing 44 px
    up/down move buttons/actions) — never drag-only.
- **Resizable panels (D18 approved for responsive multi-pane; evaluate resize
  based on usability evidence):** programme-editor week/day columns and
  desktop calendar side panel may persist bounded widths (min 180 / max 360 px)
  with pointer + keyboard separator semantics; not required for the initial
  desktop implementation unless usability evidence supports it.

## 5. Route and destination map (proposed)

Final route ids are registered in `js/navigation/destinations.js` during the
owning milestone; the map below is conceptual/not production-implemented in M0
except where already existing.

| Surface | Proposed route (illustrative) | Parent / Back | Gate |
| --- | --- | --- | --- |
| History (existing primary) | existing `activities` route | Persistent dock (five) / header action (four) / Classic overlay | none |
| Food diary | `#/nutrition` | Home / Analytics / desktop sidebar | `nutrition` module |
| Add food search | `#/nutrition/search` | Food diary | `nutrition` |
| Barcode scan | within search sheet/route | Food search | `nutrition` + camera permission |
| Recipes list/detail/edit | `#/nutrition/recipes` | Food diary / desktop sidebar | `nutrition` |
| Nutrition insights | `#/nutrition/insights` | Food diary / Analytics | `nutrition` |
| Nutrition targets/settings | Settings leaf `#/settings/nutrition` | Settings | `nutrition` (toggle visible when off) |
| Daily coaching | `#/coach` | Home / Analytics / desktop sidebar | none |
| Weekly review | `#/coach/weekly` (or existing Progress review link) | Coach / Analytics | none |
| Coaching settings | Settings leaf `#/settings/coaching` | Settings | none |
| Sync & devices | Settings panel/route | Settings → Data & privacy | sync configured |
| Pair device | sheet/route from Sync | Sync & devices | sync configured |
| Conflict review | route/sheet from Sync | Sync & devices | unresolved conflicts only |
| Server setup | within Settings → Data & privacy | Settings | none |
| Background editor | `#/settings/appearance/background` | Appearance | none |
| Dashboard presets | sheet/page within Appearance/Customise Home | Appearance | none |

Rules: existing compatibility aliases/legacy hashes remain; no new route may
reuse an existing destination id; module-off routes show a safe explanation or
redirect to the owning enable row rather than an orphan; deep links carry exact
dates/ids; Back restores origin/focus/scroll/filter state.

## 6. Discoverability content rules

- **Empty/disabled states explain value without nagging.** Disabled Nutrition:
  Settings → Nutrition states it is off and training data unchanged. Home shows
  no teaser card when off.
- **No false urgency.** Sync pending/conflict chips show counts/last sync; no
  red badge without a conflict/error; no modal on launch for sync.
- **One primary action per screen.** Today stays Start/Resume/Review; Food
  diary primary Add food; Coaching primary preview/accept suggestion; server
  wizard one primary per step.
- **Coach entry only when meaningful.** No recommendation → quiet state with
  Weekly review/Settings links, not an invented suggestion.
- **Search and deep links.** Settings search includes new rows with synonyms;
  Analytics/Progress report links and existing deep links keep working;
  desktop sidebar highlights active owner; mobile Back follows existing rules.

## 7. Acceptance criteria for navigation (implementation gates)

1. All 140 existing destinations and 552 intents remain reachable; new
   destinations/intents declared with parent/gate/owner and probed.
2. **New five-item default** Home | Train | History | Analytics | Plans is
   preserved; **optional four-item** mode and **Classic** remain working and
   reversible; no sixth/seventh mobile tab is added.
3. History remains a genuine primary destination in five-item mode with
   persistent navigation, correct Back, search, filters, calendar/list and
   exact record details; History detail Back restores prior search/filter.
4. Nutrition/Coach are contextual via Home, Analytics, quick actions, Settings
   and desktop navigation; disabled Nutrition leaves no dead control/home card.
5. Active workout remains protected from all new modules/actions; no
   nutrition/coaching/server control is visible in cockpit/rest/finish/receipt;
   Back/notification return restores cockpit with inputs/rest/scroll intact.
6. Desktop sidebar collapses at <900 px; no horizontal overflow at 320–2560 px;
   keyboard reaches every new control; Escape/Back closes sheets; focus returns
   to trigger.
7. 200% text on Home/Food/Coaching/Appearance/Calendar/Editor/Sync/Conflicts/
   History has no clipped controls or document horizontal scroll. Updated
   prototype verification: **399 renders / 0 failures, 93/93 checks**.
