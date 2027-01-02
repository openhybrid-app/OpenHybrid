# 09 — M4: Nutrition and food tracking

*Status: proposed. Prototype evidence: `06-food-mobile-*`, `07-food-search-*`,
`07-food-scan-*`, `08-recipe-*`, `09-nutrition-analytics-*`,
`alt-desktop-food-*`; interactive routes `#/food`, `#/food-search`,
`#/food-scan`, `#/recipe`, `#/nutrition-analytics`, `#/desktop-food`.*

## 1. Product goals and non-goals

**Goals:** make daily logging fast and useful for athletes; support
Australian foods first; show provenance and estimates honestly; integrate with
training, bodyweight, measurements, fasting, recovery, coaching, optional
self-hosting and backup/export/restore; be completely optional/hideable.

**Non-goals / constraints:** no compulsory third-party account, no API keys in
the client, no unlicensed food/photo data, no AI photo estimation dependency,
no automatic target changes, no automatic double-counting of exercise
expenditure, no claim that estimates are measurements or medical advice, no
duplicate bodyweight/measurement store (read existing canonical owners).

## 2. Daily diary experience

### 2.1 Information hierarchy (mobile)

1. **Date navigation**: Previous / Today label + exact date / Next; only loaded
   synthetic day in prototype; production supports real dates, calendar jump,
   and copy-day.
2. **Daily energy card**: remaining kcal/kJ (computed `target − logged`, floored
   at 0 with explicit over-target state when exceeded), logged vs target and
   training/rest-day label; kcal/kJ toggle (display only, storage canonical
   kcal); energy progress; macro/fibre rows with logged/target values; meal
   count; water summary; estimated maintenance chip labelled **Est.**
   Prototype defaults: 2,550 kcal target, 1,104 logged, 1,446 remaining
   (dynamic from entries).
3. **Meal groups** (Breakfast, Lunch, Dinner, Snacks by default; custom groups
   supported): per-meal kcal/kJ total, entries with name/serving/quantity,
   provenance chip (AFCD/USDA/OFF/Custom/Recipe), snapshot marker for recipe
   version, remove control with Undo, and “Add food to <meal>” action. Deleting
   a meal group moves entries to a safe group (never deletes entries) and is
   confirmed/undoable.
4. **Water**: canonical millilitres, +/- 250 ml quick controls (prototype
   1.60→1.85 L), progress vs daily target, date-scoped; included in export.
5. **Quick actions**: Add food (opens target meal), Quick calories (manual
   kcal + optional macros sheet), Copy day, Copy meal, Fasting link (existing
   module), optional alcohol toggle/section. Prototype implements add/remove/
   water/units and demonstrates copy/quick/alcohol/fasting controls as
   preserved/planned surface notes.
6. **Provenance note**: explains values are snapshots at log time and sources/
   licences; visible attribution when external data is used.

Desktop adds two-pane layout (meal panels + macro summary/favourites/Coach
note) using same models/components (`#/desktop-food` prototype).

### 2.2 Entry behaviour

- **Search/add** (`#/food-search`): search field filters cached/bundled food
  and custom foods instantly; source filter chips (All/AFCD/USDA/Open Food
  Facts/Custom); recent/favourites cache (bounded, e.g. 30 recent); selecting a
  result reveals per-100 g nutrition, serving selector (grams/ml/household with
  gram conversion), meal selector, calculated serving energy/macros, and Add.
  Adding updates diary totals immediately and remembers recent.
- **Offline notice** states built-in/custom/cached foods work without network;
  online lookup must be explicitly enabled with clear disclosure. Prototype
  shows `Offline search` banner and no network requests.
- **Barcode scan** (`#/food-scan`): camera preview (simulated in prototype),
  manual barcode fallback input, cached match result with provenance and serving
  quick-add; no match → create custom food or (if consented) online lookup.
  Online lookup toggle off by default; consent copy says only barcode/query is
  sent, never diary/profile/device identity; production must ensure frames never
  leave device and camera permission requested only on scan action.
- **Serving sizes / units**: store quantity in canonical grams or millilitres
  plus original unit/serving descriptor; household units display with gram
  equivalents; raw vs cooked label per food/serving; ml→g uses density only
  when provided (never assume 1 ml = 1 g for oils etc unless source says);
  per-serving calculation = `per100 * grams / 100`.
- **Quick calories**: stores a user-entered diary entry snapshot (`source:
  quick`, optional name, kcal + optional macro/fibre values; missing macros
  remain missing, not zero).
- **Copy meal / Copy day**: duplicates entries with **new entry IDs** and
  snapshot values, target date/meal; user can edit/delete; no reference to the
  source recipe changes history.
- **Delete/Undo**: deleting an entry removes from totals immediately and offers
  Undo restoring exact position/identity; no silent day deletion without
  confirmation; dates/timezones stored as local `YYYY-MM-DD` dates.

### 2.3 Entry snapshot semantics

Every diary entry stores the nutrient values shown at log time (snapshot),
along with source reference/version. Recipe edits or food-database updates
never rewrite past entries. Updating a recipe creates a new recipe version;
future logs use the new version; today’s logged lunch stays “recipe v3”
(prototype demonstrates: editing and saving v4 keeps “today’s lunch is still
version 3”). Optional “update future recipes in saved meal” is explicit, never
retroactive.

## 3. Recipes and saved meals

Prototype `#/recipe` shows: name, servings, cooked weight, ingredient rows
(food source, grams, preparation), add/remove ingredient, live totals per
serving and per 100 g, token/fibre, version/history notice, save changes.

- **Ingredient model:** each ingredient references a food/source (or custom
  food) + canonical grams (or ml with conversion) + preparation/raw-cooked
  label + optional note. Ingredient nutrient snapshot is taken when recipe
  version is saved; changing ingredients/servings/cooked weight creates a new
  version (or explicit edit with version increment).
- **Totals:** total = sum ingredient snapshots; per serving = total / servings;
  per 100 g cooked = total / cookedWeightG × 100. If cooked weight missing,
  per-100 g is unavailable (explicit “add cooked weight” state) — do not assume
  raw weight; raw weight may be shown separately labelled.
- **Servings** positive integer/number validated; minimum 1; zero/negative
  rejected inline; cooked weight positive, bounded.
- **Saving:** Save creates new version if content changed; “unsaved” state;
  Cancel/Back discards without writing; saved recipes appear in Recipes list,
  can be logged as a meal entry (serving count/grams), copied, renamed,
  archived/deleted with Undo where meaningful. A historical diary entry never
  loses its values if recipe deleted (snapshot retained; reference marked
  deleted).
- **Saved meals** (non-recipe group of multiple foods) vs **recipes**
  distinction: saved meal stores item references/quantities to add quickly;
  logs snapshot at add time; recipes calculate nutrients from ingredients.
  Prototype only recipes shown; saved meals documented for M4.

## 4. Targets, body composition and adaptive estimates

### 4.1 Target modes

- **Manual targets:** kcal (or kJ display), protein/carbs/fat/fibre optional;
  training-day and rest-day targets; weekly average goal optional. Missing
  nutrient target means no bar/target, not zero.
- **Goal presets:**

| Goal | Proposal | Guardrails |
| --- | --- | --- |
| Maintenance | Target around estimated maintenance; user confirms | Expectation ± range; no guarantee |
| Fat loss | Configurable rate of loss (e.g. kg/week) and target weight; suggested energy deficit from user-confirmed rate | Rate bounds/warnings for very aggressive rates; not medical advice; no auto-apply |
| Lean bulk | Configurable rate of gain; suggested surplus | Rate bounds; distinguish weight trend from lean mass claims |
| Recomposition | Small deficit/surplus or maintenance with protein emphasis; no promise of simultaneous fat loss/muscle gain | Label estimate/behavioural strategy, not physiological guarantee |
| Custom | Direct calorie/macro targets (training/rest day) | Explicit user control |

- **Weight trend:** reuse canonical bodyweight owner (`js/metrics/bodyweight.js`):
  raw weigh-ins, moving-average/trend window (e.g. 7-day/14-day), change over
  configurable window; show weigh-in count/gaps; no prediction of tissue
  composition or exact “fat lost”. Waist/body measurements from existing owner
  shown alongside with dates; no duplicate measurement store.
- **Weekly averages:** compute intake average over **logged days only** with
  explicit logged-day count/coverage; never treat missing days as zero; offer
  “fully logged days” coverage; target vs average clearly separate.

### 4.2 Estimated energy expenditure (proposed deterministic model)

- **Feasibility guard:** only show an adaptive maintenance estimate when there
  is adequate evidence: e.g. at least 10 logged intake days with complete
  energy within the trailing 21–28 days **and** at least 4–7 weight trend
  observations across the period (owner decision D9; thresholds configurable in
  pure model). Below threshold show honest “Need more logged days/weigh-ins”
  coverage state.
- **Model:** energy balance estimate from mean logged intake and observed
  weight trend slope (kg/week × energy density ~7,700 kcal/kg as an accepted
  approximation), with smoothing/outlier guards (moving-average weight trend,
  minimum period length, cap rate of change) and a displayed uncertainty range
  reflecting coverage/data scatter; labelled **Estimate**, never measurement.
  This mirrors public high-level principles (MacroFactor/Garmin) without copying
  proprietary code.
- **Never automatically change targets.** Coach may propose an update with
  evidence/confidence/alternatives; user must accept/apply explicitly. No
  double counting of exercise: targets are independent of activity calories;
  if user opts to display estimated exercise energy, show it separately from
  intake/target, never auto-add it to the daily allowance. Missing wearable/
  activity data does not block the diary.
- **Confidence:** Medium/High/Low/Insufficient based on logged-day coverage,
  complete days, weigh-in coverage and stability; always shows the inputs and
  missing evidence. No false precision; round ranges.

## 5. Food data architecture and licensing

### 5.1 Source strategy (recommended)

**Bundled/offline first + optional consented online lookup; user custom foods
always win; separate source tables with provenance.**

| Tier | Source | Role | Access/licence handling |
| --- | --- | --- | --- |
| Local bundled/pack seed | **AFCD Release 3** (Australian generic foods, 1,588 entries; optionally AUSNUT legacy only if useful) | Australian-first generic foods work offline (search/recipes) | FSANZ data user licence (based on CC BY-SA 3.0 AU): visible attribution/link, share-alike on adapted dataset, disclaimer, release metadata. **Legal review before bundling**; if distribution constraints are too complex, offer AFCD as an **optional download pack** stored in IndexedDB rather than bundled in APK/precache. |
| Local bundled/pack optional | **USDA FoodData Central** generic Foundation/SR Legacy (CC0) | International generic foods; optional broader coverage | CC0, cite FoodData Central; no API key needed for a pre-exported CC0 dataset; if using live API, key must be server-side/user-supplied and never committed/embedded. |
| Optional online | **Open Food Facts** search & barcode | Packaged/branded products, barcodes, international coverage | ODbL attribution/share-alike, custom User-Agent, rate limits (product 15/min/IP, search 10/min/IP as published; respect), no bulk scraping, explicit consent, per-user cache; images off by default. Access via: (a) configured self-hosted server proxy (preferred when server present; caches with attribution; no credentials in client), or (b) direct client request only after explicit consent in standalone with strict rate limiting/User-Agent. |
| Custom | User-created foods/corrections | Any missing food, label entry, café meal | Local; `source: custom`; optional variant fields; provenance shown; included in export/backup/sync. |
| Quick entry | Manual calories/macros | Fast logging | No food-database link; labelled quick entry. |

**Why not client-embedded third-party API keys:** USDA requires a key that must
not be public; OFF doesn't require a key but requires identifying User-Agent and
raises privacy (IP exposure) and rate-limit concerns. The self-hosted server can
hold configured provider keys and proxy lookups with caching; standalone
defaults to bundled/custom/cached foods and optional direct OFF with clear
consent. No mandatory external account.

**Bundling policy decision (D5):** To protect the workspace precache budget and
licence clarity, recommendation is:

- ship a **small curated Australian/generic starter set** only after legal
  review (or start with a compact CC0/own dataset + optional AFCD/USDA packs),
  and/or offer downloadable AFCD/USDA/OFF-derived packs stored in IndexedDB
  with licence/date/size shown;
- never precache massive food JSON in `sw.js`; food packs are optional local
  data, not code;
- keep each source's entries separate with `source`, `sourceId`, `release`,
  attribution; do not create a single redistributed merged database without
  legal review.

### 5.2 Entry quality and provenance

- Display source + source id/version + verification note on food detail and
  diary entry; source filter in search; "community entry" warning for OFF;
  verified/labelled distinctions.
- Missing nutrient values stored as `null`/absent, never `0`; per-serving
  calculated only for available fields; totals show “partial data” indicator
  when micros incomplete.
- Duplicate/inaccurate entries: search shows name/source/serving/notes so user
  can choose; user can **correct/override** an entry locally by creating a
  custom food linked to source id (`overrideOf`), without mutating shared source
  data; highest priority in search for that user; corrections included in
  export.
- Barcode miss: offer create custom food (prefill barcode), or online lookup if
  consented; never silently guess nearest product.
- Raw vs cooked and household measures explicit; density optional; editable
  serving grams only where source has defined serving or user confirms custom
  serving (no invented nutrition).
- Offline favourites/recent cache bounded; search works with local data;
  cached online results marked with fetch date/attribution and obey ODbL;
  privacy/consent state stored locally (not synced).
- Food photos/recipe images: **not required for 0.43.0**; avoid OFF image
  licensing/third-party rights complexity; if added later, separate approval.

### 5.3 Attribution/licence deliverables (before shipping data)

- `NOTICE.md` / `LICENSES/` entries for each used source with exact licence
  text/links, release/version and modifications notice.
- In-app Settings → About → licences and food detail/search footer attribution
  (“Contains data from Open Food Facts, available under the Open Database
  License”, FSANZ attribution, USDA FDC citation as applicable).
- No use of Open Food Facts/USDA/AFCD logos without permission; no implied
  endorsement.
- Verification test/checklist that shipped bundles contain only cleared sources
  and attribution strings; `scripts/privacy-check`/licence review gate.

## 6. Integration

| Surface | Integration |
| --- | --- |
| Home | Optional Fuel card (remaining/macros/Quick Log) and Log food quick action only when Nutrition on; no card when off; Today remains first; no nutrition data in active workout |
| Train / active workout | **None**; fasting/nutrition never appears in cockpit/rest/finish/receipt |
| Analytics (New label; Classic label Progress) | Optional Nutrition band linking to insights/targets/recipes; weight/measurements/fasting reports remain canonical; no duplicate chart models |
| Bodyweight / measurements | Read existing canonical logs/trends; targets may reference target weight; adding a weigh-in from diary uses existing weigh-in flow/owner |
| Fasting | Existing fasting module independent; optional correlation/notes in insights clearly labelled observational; no forced coupling; fasting status can show as a quiet context line |
| Recovery | Optional coach insight may use nutrition adherence (logged days only); never blocks training or claims medical recovery |
| Coaching | M5 may consume targets/averages/coverage/weight trend as optional inputs; suggestions never auto-change targets; no punishment for not tracking |
| Calendar | Optional training-day/rest-day target lookup based on canonical schedule for the day; if schedule changes, targets remain user-confirmed rules, no silent retroactive diary rewrite |
| Self-hosting/sync | Custom foods, recipes, diary entries, water, targets, favourites/recents (bounded) and food corrections are synced entities; online lookup consent/cache/device settings local; server may proxy lookup; no diary/profile sent in lookup |
| Backup/export | Nutrition included in validation/merge/restore/export from first migration; custom CSV/JSON addition optional; encrypted/full backup covers; recipe version/snapshot preserved; no silent discard |
| Module disable | Toggle hides Home/Analytics/Progress/Settings entries and stops lookups; no data deletion; re-enable restores; exporting data still possible from Data & backup |

## 7. Proposed local model (extended in doc 11)

```ts
interface NutritionState {
  version: 1;
  targets: {
    unit: 'kcal' | 'kJ';                 // display preference; canonical stored energy kcal
    goalType: 'maintain' | 'fat_loss' | 'lean_bulk' | 'recomposition' | 'custom';
    rateKgPerWeek?: number; targetWeightKg?: number;
    trainingDay: NutrientTarget; restDay: NutrientTarget;
    weeklyAverageKcal?: number | null;
    userConfirmedAt: string;             // manual/confirmed target snapshot
  };
  mealGroups: Array<{ id: string; name: string; order: number; archived?: boolean }>;
  entries: Record<string, DiaryEntry>;   // may be split-storage slice for years
  waterByDate: Record<string, number>;   // ml
  recipes: Record<string, Recipe>;
  customFoods: Record<string, CustomFood>;
  favourites: string[]; recent: string[];
  settings: { alcoholEnabled: boolean; showMicronutrients?: boolean };
}
interface DiaryEntry {
  id: string; date: string; mealId: string; createdAt: string;
  nameSnapshot: string; quantity: { grams?: number; ml?: number; servingLabel?: string };
  nutrientsSnapshot: { kcal: number; proteinG?: number; carbG?: number; fatG?: number; fibreG?: number; micros?: Record<string, number> };
  source: { kind: 'afcd'|'usda'|'off'|'custom'|'recipe'|'quick'; sourceId?: string; sourceRelease?: string; recipeId?: string; recipeVersion?: number };
  notes?: string;
}
```

All nutrition inputs explicit; `null`/undefined means missing. No macros derived
from kcal unless explicitly labelled as an estimate and marked source-specific.

## 8. Edge cases and acceptance criteria

### Edge cases

- 0 entries day/meal → honest empty (“Nothing logged; add food”); 0 remaining
  vs over target; partial macro data from food source; missing cooked weight
  in recipe; raw vs cooked; recipe deleted after logging; recipe changed
  (history preserved); duplicate meal names; custom meal deleted; day copied
  across midnight/timezone; DST/local date; kcal/kJ toggling rounding
  consistency; grams vs ml density; barcode miss/duplicate; offline with no
  cached pack; quota exceeded storage; image not included; import of unknown
  newer fields; merge same entry id different device; disabled module while
  deep link opened; nutrition-only profile without sex/training? (profile sex
  remains required existing gate; onboarding still asks explicitly, no bypass).

### Acceptance criteria (implementation gates)

- **AC-M4-1:** With Nutrition off (existing/default), zero Home/Analytics/Progress/
  Settings clutter, no network calls, all existing app checks unchanged; toggle
  on/off never deletes data; deep link routes gated safely.
- **AC-M4-2:** Adding/removing entries updates totals live; Undo restores exact
  entry; kcal/kJ conversion exact (1 kcal = 4.184 kJ) display-only; water
  increments; copy meal/day creates new IDs/snapshots; all dates local and
  round-trip across reload/migration.
- **AC-M4-3:** Recipe totals recompute correctly from ingredients/servings/cooked
  weight; saving creates version; editing never changes past diary snapshots;
  missing cooked weight doesn't show fake per-100g; validation rejects invalid
  numbers inline.
- **AC-M4-4:** Search works offline with bundled/custom/favourites; source
  filters/provenance/attribution correct; online lookup off by default and
  enabled only with explicit consent; no API key in client/bundle; no diary/
  profile sent; rate-limit/User-Agent handling tested; barcode miss creates
  custom food; overrides do not mutate shared source data.
- **AC-M4-5:** Targets/goals/weeks/weight trend/estimates have adequate-evidence
  guards; estimates labelled with range/confidence/evidence; missing days
  excluded from averages and shown as gaps; no auto target changes or exercise
  double counting; no medical/tissue claims.
- **AC-M4-6:** Nutrition data flows through schema v26 migration (backup/
  validation/merge/restore/round-trip/Undo), export/backup and optional sync
  identities with snapshots; disabled module data survives; large multi-year
  dataset budget passes.
- **AC-M4-7:** Full accessibility/visual inspection: Light/Dark/AMOLED, 320/
  360/390/412/768/1024/1440+ and 200% text, 44px targets, keyboard/add-remove
  flows, real-browser screenshots inspected; existing preserved features green.
