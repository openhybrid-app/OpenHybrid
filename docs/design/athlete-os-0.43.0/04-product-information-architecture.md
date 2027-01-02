# 04 — Product information architecture

## 1. Product purpose and principles

OpenHybrid 0.43.0 is a **private, open-source, personal athlete operating
system**. It should serve an athlete training three times a week and one
managing a complex hybrid programme: strength and hypertrophy, running and
endurance, HIIT/F45/functional conditioning, cycling, swimming and walking,
motocross/enduro, nutrition/body composition, recovery and general health, with
structured programming and progression.

Product principles (inherited from `PRODUCT.md`, extended only where the owner
has explicitly commissioned this programme):

1. **Local-first and standalone complete.** PWA and Android work offline with
   no account, server, subscription, ad or tracking. The optional server adds
   sync/access, never removes local capability.
2. **One coherent app, not five products.** Nutrition and coaching are
   optional modules nested into the existing loop; the workout loop remains
   primary and fastest.
3. **Question before feature.** Home answers “what today?”; Fuel answers “what
   needs logging/remaining?”; Progress answers “is it working?”; Coach answers
   “what should change, why, and how sure are we?”.
4. **Honest data.** Recorded observations, estimates, measurements, missing
   data and zero are distinct everywhere. No invented scores, diagnoses or
   first-time PRs.
5. **User control and reversibility.** Recommendations are suggestions;
   deletion/removal has confirmation/Undo; sync conflicts require an explicit
   choice; disconnect/disable never deletes local records.
6. **Ownership and portability.** Every domain works with backup/export/import/
   merge/restore; no lock-in or hidden database.
7. **Studio visual language and accessibility.** Extend the approved system;
   reflow at 320 px and 200% text; Light and Studio dark; reduced motion;
   keyboard and non-gesture paths; 44 px targets.

## 2. Personas and required fixture coverage

Implementation must stay useful for every persona below; the deterministic
fixture set is specified in [20-synthetic-fixtures-plan.md](20-synthetic-fixtures-plan.md).

| Persona | Primary job | Product implication |
| --- | --- | --- |
| New user | Start safely without configuring everything | Onboarding offers optional Nutrition/Coaching/Server without blocking; empty Home/Today honest; no fabricated plan |
| Strength-only athlete | Follow planned session/routine and progress | Food/Coach modules optional and visually quiet when enabled; Today action first; no nutrition nagging |
| Runner | Log runs, understand pace/load/recovery | Running preserved; coaching hybrid/interference advice only with recorded evidence; nutrition optional |
| Hybrid athlete | Balance strength + endurance + conditioning without double counting | Modality-separated load/balance; coaching subordination/interference rules; Fuel/Coach integrated on Home/Progress |
| F45 participant | Quick class logging, sRPE once, load context | Conditioning category preserved; nutrition/coaching can use class sessions without fabricating exercises |
| Motorsport athlete | Record enduro/motocross separately | Motorised category separate; no human-distance conflation; recovery/load notes distinguish external load |
| Nutrition-only tracker | Fast diary without training setup | Module can be enabled independently; Home Fuel card can work with no plan; Food Diary is one tap away; diary usable with no wearable/server |
| Experienced athlete | Dense history/analytics, desktop planning, multi-device | Performance budgets on large history; desktop shell; optional sync with conflict clarity |
| Incomplete wearable data | Manual/no wearable, gaps | Missing data lowers confidence; no punishment; no required Health/Garmin |
| Offline athlete | No network for days/weeks | All logging/views/recipes/search favourites/custom foods work; pending sync visible; no forced sign-in |
| Multiple devices conflicting | Phone + desktop edits | Entity-level sync; explicit conflicts; active workout protected; never whole-state LWW |
| Restored historical athlete | Import old backup/delete/undo | Validation/merge/restore/Undo; no silent data resurrection/deletion; original schema backup readable |
| Large multi-year dataset | Years of training + nutrition | Bounded DOM, archived/sliced storage, fast profile/switch/charts; backups stay within limits |

## 3. Information architecture

### 3.1 Primary destinations (unchanged)

| Destination | Canonical owner | Role in 0.43.0 |
| --- | --- | --- |
| **Home** | `js/home.js`, `js/dashboard/*` | Today decision first; readiness; week rail; optional Fuel card (if Nutrition module on); Coach note; existing quick actions; existing classic modules/performance; desktop dashboard is Home’s large-screen layout |
| **Train** | `js/train/view-train-landing.js`, `js/workout.js` | Unchanged workout landing + active cockpit; quick starts; history/library; desktop adds focus-mode cockpit and plan links; **no food/coaching/server controls in cockpit** |
| **Progress** | `js/analytics.js`, `js/analytics/views/*` | All nine Analytics areas + all detailed reports; adds optional **Nutrition** band linking to Nutrition insights and diary when module enabled; existing Recovery/Body/Fasting bands remain |
| **Plans** | `js/programs/library.js`, `js/programs/detail.js`, `js/program_builder.js` | Existing plans/routines/library; desktop training calendar and multi-pane editor are large-screen presentations of the same owners/schedule/editor |
| **History** | `js/activities.js`, `js/activities/*` | Exact record, calendar/list/search; primary destination via Home/Train/desktop sidebar (not a fifth mobile dock); desktop master/detail uses same rows |
| **Settings** | `js/settings/*` | Home gear; existing 7-category/leaf IA preserved, new leaves added additively (below) |

### 3.2 New module surfaces (pushed/contextual)

| Surface | Entry points (proposed) | Parent/back | Module gate |
| --- | --- | --- | --- |
| **Food diary** (`#/nutrition` proposed; final route naming in M4) | Home Fuel card → Diary; Home quick action “Log food”; Progress Nutrition band → Diary; desktop sidebar Fuel → Food diary; diary quick-add from meals | Home (mobile), Progress (analytics), desktop sidebar | `settings.modules.nutrition` (new, off/opt-in; see §4) |
| **Food search / Add food** | Diary meal “Add food”; Diary quick Add; barcode scan entry; recipe ingredient add | Food diary | nutrition |
| **Barcode scanner** | Search screen tab/scan action; manual barcode fallback | Search | nutrition (+ camera permission only while scanning) |
| **Recipes / saved meals** | Food diary subnav Recipes; diary saved meal/recipe row; desktop sidebar Recipes | Food diary | nutrition |
| **Nutrition insights** | Food diary subnav Insights; Progress Nutrition band; Home Fuel “Insights”; desktop sidebar | Food diary / Progress | nutrition |
| **Food targets & settings** | Nutrition insights/Diary header → Targets; Settings → Training → Nutrition (or new Fuel settings leaf) | Food/Nutrition | nutrition |
| **Daily coaching** | Home Coach note “Open coaching”; Home brief; Progress review/insights; desktop sidebar Coach → Daily | Home / Progress | always available; does not require nutrition/wearable/server |
| **Weekly review** | Daily coaching → Open weekly review; Progress Reviews band (existing review preserved); Home Coach note; desktop sidebar | Coach / Progress | always available |
| **Coaching decisions/history** | Daily coaching footer / Weekly review (decisions are inline + optional history disclosure) | Coach | always |
| **Home background editor** | Settings → Appearance & personalisation → Home background; Appearance settings preview card | Appearance | always (device-local) |
| **Appearance & personalisation** | Existing Settings → Appearance; Home gear; sliders Customize Home remains for layout | Settings | always |
| **Self-hosted server setup** | Settings → Data & privacy → Self-hosted server (new leaf/panel) when user chooses to configure; desktop sidebar footer “Server setup” | Settings / Sync | optional; never prompted unless user opts in |
| **Device pairing** | Server setup completion; Sync & devices → Pair device; deep link from desktop sync screen | Sync | sync enabled |
| **Sync & devices / status** | Header sync chip only when configured; Settings → Data & privacy → Sync; desktop sidebar footer status | Settings/Sync | sync enabled |
| **Conflict review** | Sync & devices → Review conflicts; global non-modal indicator only when unresolved; desktop sidebar Sync entry badge | Sync | sync enabled |

Settings additions (additive to the 13 canonical leaves + Profile):

- **Appearance & personalisation** extends existing leaf with new rows:
  Home background, Typography & density (existing text size stays the owner;
  density additive), Dashboard presets, Launcher icon (existing page extended),
  Seasonal themes (existing page).
- **Training** gains a Nutrition/Fuel entry either as a new leaf
  (`training.nutrition` or a top-level “Fuel” category if owner prefers) covering
  module toggle, targets, meal groups, energy unit (kcal/kJ), online food data
  consent, barcode source note, water/alcohol defaults, recipe preferences.
  Recommendation: keep one **Fuel** leaf under Training or its own
  `nutrition` leaf registered in `SETTINGS_PAGES`, no duplicate rows.
- **Coach** preferences: daily recommendation display, confidence/explanation
  verbosity? (keep minimal: recommendations on/off, weekly review visibility,
  dismiss/snooze history reset, no wearable requirement). Could live as a
  “Coaching” leaf under Training/Appearance? Recommendation: small `coaching`
  leaf under Training (or Progress) to avoid a new Settings maze.
- **Data & privacy**: existing Data & backup page gains sections/rows: Sync &
  server (enable/disable, server URL, device pairing, conflict review, last
  sync, disconnect), Server backups are configured on the server; mobile local
  backup reminders unchanged. Explain credential boundary and that WebDAV
  backup is separate from live sync.
- **Modules**: Nutrition added to existing Modules leaf with explicit opt-in
  default; Coach has no mandatory module toggle (it is a read-only lens; can
  hide Home/Coach entries via existing Customise Home/Progress if desired),
  or add presentation toggles without deleting data.
- **About → licences**: new food data source attribution (AFCD FSANZ, USDA FDC,
  Open Food Facts ODbL) when enabled; exact notices in `NOTICE.md`/`LICENSES/`.

### 3.3 Desktop sidebar IA (Concept A recommendation)

Primary groups in order, matching mobile destinations/owners; no parallel
data sources:

1. **Train** — Dashboard (Home), Calendar (Plans/History dated views), Plan
   editor (Plans), History
2. **Fuel** — Food diary, Nutrition insights, Recipes (visible when Nutrition
   enabled)
3. **Coach** — Daily coaching, Weekly review
4. **Explore** — Navigation concepts / Design alternatives are documentation
   only, not production; in production this area contains canonical links such
   as Exercise library/Templates if needed, not prototype links.
5. **Footer** — Sync status chip (when configured) → Sync & devices; Server
   setup (when self-host preference selected) → Settings route; Settings gear
   → existing Settings screen; profile/avatar.

Active workout collapses the shell to focus mode (no sidebar, no Fuel/Coach/
server distractors; mobile hides bottom dock as today). This guarantees a fast
path to log a set without unrelated module controls.

## 4. Module defaults and discoverability

- **Existing users:** migration must not change their current experience or
  show new Home cards by default. `settings.modules.nutrition` defaults to
  **off** for existing profiles (absent = off for existing? Implementation
  detail: migration sets `false` for existing profiles, new onboarding can
  choose enable). Adding a module default `false` is safer than a fabricated
  default `true`; owner decision D7 in `18-risks-and-owner-decisions.md`.
- **New users:** onboarding asks one optional question (“Track nutrition?”) or
  surfaces it in Settings; no compulsory setup; Home empty state offers quick
  enable. A nutrition-only user can skip training setup and still reach Food
  diary.
- **Discovery when enabled:** Home Fuel card + quick action, Progress Nutrition
  band, desktop sidebar Fuel group, Settings search entries for Food/Nutrition/
  Recipes/Water/Macro/Targets/Sync/Coach. When disabled: no Fuel card/quick
  action, no Progress band, Settings search shows only the enable row (not dead
  entries), existing Home/Today unaffected.
- **Coaching discovery:** Home Coach note only when a meaningful recommendation
  exists (or an honest “no suggestion / more data needed” quiet row, not a fake
  card); Progress overview/reviews link; desktop sidebar. No nudge to connect a
  wearable.
- **Server discovery:** never advertised by default on Home; Settings → Data &
  privacy entry and optional desktop sidebar footer. Header sync chip only
  appears after configuration; unconfigured users never see sync error states.
- **Settings search/anchors:** new rows register in `js/settings/registry.js`
  with synonyms (fuel/food/diary/calorie/macro/protein/recipe/water/kcal/kJ;
  coach/recommendation/readiness; server/sync/pair/self-host/backup) so existing
  search reaches exact rows/anchors and returns no result for hidden modules
  where appropriate.

## 5. Domain ownership for 0.43.0 (proposed)

| Domain | Pure model owners | Mutation/persistence owner | Presentation | Navigation |
| --- | --- | --- | --- | --- |
| Personalisation/backgrounds | `js/theme/tokens.studio3.js` extension; new pure `js/personalisation/model.js` (prefs normalisation, contrast check) | existing `settingsStore`/`updateStudio3Prefs`; new `js/personalisation/media-store.js` (IndexedDB `appearanceMedia`, DB v6) | `js/studio3/appearance-page.js` new rows/pages; Home hero renderer | existing Appearance destinations + new background editor destination |
| Desktop shell | pure layout/breakpoint helpers if needed; no new data | existing settingsStore preferences (device-local) | new `js/ui/desktop-shell.js`, feature desktop views under existing domains | existing destinations; no parallel routes |
| Nutrition | new `js/nutrition/*` pure models: units/energy, food math, recipe math, targets, diary totals, expenditure estimator, provenance | `js/nutrition/store.js` + additive state root `nutrition`; split-storage slices for long diary; import/merge/restore adapters | `js/nutrition/view-*.js`, desktop diary, Food settings leaf | new destinations registered in `destinations.js` with module gate `nutrition`, parent Home/Food/Progress; intents registered and tested |
| Coaching | new `js/coaching/rules/*` + `js/coaching/model.js` (compose existing owners, explain/confidence) | additive `coaching.decisions` store; derived recommendations not persisted as truth | `js/coaching/view-daily.js`, `view-weekly.js`, Home/Progress note adapter | new destinations with parent Home/Progress; no module gate needed but presentation prefs |
| Self-hosted sync | new `js/sync/*` protocol codecs/merge/conflict/queue (pure where possible); server under new `server/` directory separate from web root | device-local sync store outside portable `appState`; server SQLite + blobs | Settings sync pages, pairing sheet, conflict review, status chip; desktop sync views | new destinations in `destinations.js` with gate `sync-configured`/`sync-enabled`; never orphan |

Each new destination must have parent/back, module gate, owner listed and
browser probe; each new `data-action` gets an entry in the 552+ intent registry
(no unregistered action); new settings rows register in `SETTINGS_REGISTRY`.

## 6. Canonical roadmap and decision tracking

- This directory is an **M0 design package**, not a competing progress tracker.
- The canonical delivery ledger remains `docs/IMPROVEMENT_ROADMAP.md`; once
  owner approves 0.43.0, scope/roadmap entries should be updated there in the
  implementation milestone, not maintained in parallel here.
- M0 decisions live in [18-risks-and-owner-decisions.md](18-risks-and-owner-decisions.md)
  and should be closed/recorded as owner approves or changes them; do not create
  another permanent checklist.
