# 03 — Competitive and technical research

*Public research completed 2 January 2027 from official product pages, public
repositories, licence files/terms and public API documentation. Capabilities
and licences were checked independently; no competitor code, artwork,
movement media, proprietary database or branding is copied. “Proprietary”
means no public source licence was identified — it is not a claim about
internal implementation.*

## 1. Method and questions

For each product/service we asked:

- What user problem and interaction pattern does it solve well?
- What architectural lesson is transferable without copying protected material?
- What limitation or licensing constraint should OpenHybrid avoid?
- What would make OpenHybrid meaningfully different while staying local-first?

Scope included the owner-requested set: OpenGym, Hevy, Strong, Liftosaur, Flex,
Lyftr (including nutrition), MacroFactor, Cronometer, Garmin Connect,
Intervals.icu, TrainingPeaks, Open Food Facts, relevant self-hosted fitness and
nutrition platforms (wger, FitTrackee, Mealie, Tandoor) and food composition
sources (USDA FoodData Central, FSANZ AFCD/AUSNUT).

## 2. Product findings

### OpenGym (`DuarteSantos8/openGym`)

- **Verified capabilities/licence:** open-source gym and body-weight tracker,
  self-hostable or phone-only; code under **AGPL-3.0**. Passkeys/WebAuthn
  profiles, per-profile JSON state, offline PWA/mobile, sync across devices
  with a stated “two devices editing at once merge field by field instead of
  overwriting each other”, Docker Compose, exported JSON/CSV, imports from
  several trackers. Exercise media is **not** AGPL: stills/animations are
  separately licensed to openGym (180 px in repo/self-hosted; larger only in
  app packages); text/catalogue has mixed origins (initial 1,324 exercises from
  ExerciseDB via an MIT dataset; newly written text is AGPL). Some docs mention
  an optional AI coach/hosted sponsors.
- **Lessons:** self-hosting + standalone phone in one product works; device
  pairing/one-time codes are expected; Explainable per-profile data folders and
  simple `docker compose up` are strong home-server ergonomics; field-level
  merge is better than whole-file overwrite.
- **Limitations/differentiation:** field-by-field merge still needs explicit
  conflict UX for same-field edits and active-workout protection; OpenHybrid
  should not attempt full lockstep feature parity, and must never use their
  media or copy their code. The separate-media licence trap reinforces keeping
  exercise instructions written and avoiding borrowed media.
- **Sources:** <https://github.com/DuarteSantos8/openGym>,
  <https://opengym.ch/docs.html>,
  <https://api.github.com/repos/DuarteSantos8/openGym>.

### Hevy

- **Verified capabilities/licence:** proprietary iOS/Android workout tracker;
  routines/folders, routine sharing, 26 prebuilt programs, previous values next
  to sets, warm-up/drop/failure set types, automatic rest timers, supersets,
  RPE, plate/warm-up calculators, social following/feeds, Apple Watch/Wear OS,
  Strava sync, body measurements; free limits (4 routines, 7 custom exercises,
  3-month graph history) and Pro subscription.
- **Lessons:** fast set logging and “previous values beside every set” is the
  core value; folders and templates are simple; live PR/set-type labelling is
  clear; social features drive retention but conflict with OpenHybrid’s
  privacy position.
- **Limitation/differentiation:** account/cloud/social/subscription model and
  Pro-gated history are explicitly not OpenHybrid’s direction. OpenHybrid’s
  chance to differentiate is hybrid strength + running + conditioning +
  motorsport + optional nutrition/coaching in one private, exportable record.
- **Sources:** <https://www.hevyapp.com/>, <https://hevy.com/pricing>,
  <https://help.hevyapp.com/hc/en-us/articles/33106320824727-Everything-You-Need-to-Know-About-the-Hevy-App-2026-Features-Guide>,
  <https://www.hevyapp.com/features>.

### Strong

- **Verified capabilities/licence:** proprietary workout tracker (iOS/Android/
  Apple Watch); empty workout/templates, rest timer, warm-up/failure/drop set
  tags, supersets, custom exercises, charts, body measurements, plate/warm-up
  calculators, CSV export, Apple Health, Siri shortcuts, cloud sync; free
  version limited to 3 templates; Strong PRO subscription. Help pages say data
  can be exported/kept by free users.
- **Lessons:** simplicity and reliability of templates + timers remain
  benchmarks; “save a performed workout as a template” is a useful loop (already
  supported by OpenHybrid routines); CSV export is expected table stakes.
- **Limitation/differentiation:** proprietary/cloud-first; no nutrition,
  recovery or local-only stance. OpenHybrid already exceeds it in hybrid
  analytics, progress reporting and local data ownership.
- **Sources:** <https://www.strong.app/>, <https://help.strongapp.io/article/228-what-is-strong>,
  <https://help.strongapp.io/article/132-strong-pro>,
  <https://help.strongapp.io/article/177-update-template-or-routine>.

### Liftosaur

- **Verified capabilities/licence:** open-source (GitHub licence file **AGPL-3.0**)
  iOS/Android/web/Apple Watch lifting tracker built around **Liftoscript**, a
  plain-text programme language for sets/reps/weights/progression/deload logic.
  Built-in programmes, exercise editor alternatives, offline use without an
  account, free cloud sync when signed in, plate calculator, rest timers,
  graphs, muscle map, measurements/sleep/nutrition read from Apple Health or
  Health Connect; premium adds graphs, plates calculator, Week Insights, rest
  notifications, watch app and API/MCP/chat integrations. Their public changelog
  notes realtime sync and workout-editor redesign; sync described as
  per-piece last-change-wins merging of different pieces and dropping earlier
  same-piece changes, with one open workout per account.
- **Lessons:** transparent, editable progression rules are a genuine
  differentiator; offline-first local storage with optional sync; rest timer
  plus plate rounding and “next set” focus; their “same-piece later change
  wins” sync is a warning for active workouts/conflicts. Liftosaur’s own docs
  say two devices editing an open workout keep the one started last — OpenHybrid
  explicitly must not do that blindly for an active workout.
- **Limitation/differentiation:** Liftoscript has a learning curve; OpenHybrid
  should keep visual authoring plus clear explanations, not expose a DSL as the
  primary interface. OpenHybrid adds running/conditioning/motorsport, Studio,
  nutrition and self-hosted ownership.
- **Sources:** <https://github.com/astashov/liftosaur>,
  <https://github.com/astashov/liftosaur/blob/master/llms.txt>,
  <https://www.liftosaur.com/features/sync-and-offline>,
  <https://www.liftosaur.com/features>.

### Flex (FLEX, `flexapp.dev`; also a separate legacy “Flex Fitness” app)

- **Verified capabilities/licence:** proprietary “private preview” app
  `flexapp.dev` (web + iPhone) is an offline-first workout and food tracker:
  routines/programs, starter programmes, held/timed/distance sets, rest timers,
  3D exercise library, guided HIIT, AI programme builder, meal logging by
  photo/description/manual, AI approximate meal estimates, daily calorie/macro
  targets with extra allowance on training days, Apple Health/Apple Watch,
  data backup and account sync, sharing via QR/five-character code, Pro
  subscription; free logging works offline without an account, AI meal
  estimates require a free account (3/day, 30/day Pro). A separate
  `tryflexapp.com` product also exists with Flex Scan photo nutrition, food
  database/barcode/recipes, nutrition updates (32 nutrients), progress photos
  and Flex Coach. Naming is ambiguous; we treat them as proprietary consumer
  apps, not reusable code.
- **Lessons:** putting Food next to Training and letting a lifting-only user
  switch Food off is directly aligned with OpenHybrid’s optional-module model;
  “recent/copy meal” and training-day variation are expected; AI features are
  clearly labelled approximate and require consent/network.
- **Limitation/differentiation:** AI photo/meal estimation sends photos/meal
  context to third-party providers (their privacy page names OpenRouter,
  OpenAI, Google Gemini) and requires accounts — OpenHybrid keeps core food
  logging manual/search/barcode offline and avoids remote AI dependencies.
- **Sources:** <https://flexapp.dev/>, <https://docs.flexapp.dev/>,
  <https://docs.flexapp.dev/data-and-privacy/privacy-and-data-use>,
  <https://www.tryflexapp.com/>.

### Lyftr (`Cawlumm/lyftr`)

- **Verified capabilities/licence:** self-hosted workout + nutrition + body
  weight tracker; web and Android; Docker Compose; single SQLite file on the
  server; Go backend + web frontend; 800+ exercise library; gym mode/rest timer;
  PRs/progression/dashboard/muscle balance; bodyweight trend; food search and
  barcode scanning through **Open Food Facts**; macro targets; offline queued
  logs for workouts/food/weight; retried saves use a client ID so duplicates
  are not created. Licence history: versions up to the change were **MIT**; in
  December 2026 the project relicensed to **AGPL-3.0-or-later** (LICENSE-MIT
  kept for old versions), with a NOTICE app-store permission and BRAND.md
  excluding name/logo/mascot/artwork. Images published for amd64, arm64 and
  armv7; documented minimum-ish deployment (Raspberry Pi 4 2 GB example).
- **Lessons:** the closest architectural analogue to OpenHybrid’s self-hosted
  goal — single SQLite file, small Docker stack, offline mobile queue,
  client-generated IDs for idempotency, explicit food provenance/OFF proxy.
  Their docs note the server downloads exercise/food public data and a barcode
  miss looks up OFF; they disclose ML Kit only while scanning.
- **Limitations/differentiation:** beta product with a narrower planning/
  progression model and no rich recovery/hybrid analytics; OpenHybrid must not
  copy their code/branding (AGPL compatibility still requires care with
  attribution/notices if code were reused — we will not reuse it). OpenHybrid’s
  design goes further on offline conflict resolution, active-workout
  protection, backup verification and deterministic coaching.
- **Sources:** <https://github.com/Cawlumm/lyftr>,
  <https://github.com/Cawlumm/lyftr/blob/main/site/src/content/docs/self-hosting.md>,
  <https://github.com/Cawlumm/lyftr/pull/377>,
  <https://github.com/Cawlumm/lyftr/blob/main/docker-compose.yml>,
  <https://github.com/Cawlumm/lyftr/blob/main/docs/GOOGLE_PLAY.md>.

### MacroFactor

- **Verified capabilities/licence:** proprietary nutrition coaching app;
  barcode scanner, verified food database, label scanner, recipe import,
  custom foods/recipes, copy/paste meals/days, goal settings (bulk/cut/
  maintenance), dynamic weekly adjustments, adherence-neutral language,
  goal ETA insights, energy expenditure estimate and weekly Check-Ins with
  coaching modules. Their help pages describe expenditure as a deterministic
  calculation from calorie intake and trend-weight change (energy balance),
  with algorithm versions (V3) improving stability/missing-data handling;
  check-ins recommend increases/decreases the user can decline; coaching
  updates pause when nutrition logging is too sparse.
- **Lessons:** separate “estimated expenditure” from “observed weight”;
  adherence-neutral copy; weekly check-in as a review ritual; user-declined
  adjustments; explicit confidence/coverage when data is missing; weight
  trend, not daily scale noise.
- **Limitation/differentiation:** closed-source, subscription/cloud product.
  OpenHybrid should implement a transparent, documented local estimator using
  established energy-balance logic (not copy their proprietary formula), label
  estimates and confidence, never auto-adjust targets, and keep a manual override.
- **Sources:** <https://help.macrofactorapp.com/en/articles/20-expenditure>,
  <https://macrofactor.com/expenditure-v3>,
  <https://help.macrofactorapp.com/en/articles/247-introduction-to-check-ins-and-coaching-modules>,
  <https://help.macrofactorapp.com/en/articles/110-how-frequently-do-i-need-to-log-my-nutrition-for-the-expenditure-algorithm-and-weekly-coaching-updates>.

### Cronometer

- **Verified capabilities/licence:** proprietary nutrition tracker; over 1M
  food entries, barcode scanning in mobile apps, up to 95 nutrients, food
  source labels (USDA, NCCDB, CRDB, custom), water tracking, exercise/biometric
  tracking and device integrations; free Basic tier includes database and
  barcode scanner (mobile), Pro for professionals. Their help pages explain
  data sources and source filtering.
- **Lessons:** provenance/source labels on every food are essential for trust;
  micronutrient depth can be optional progressive disclosure; water included
  with food; barcode miss → custom food is a standard flow.
- **Limitation/differentiation:** their curated/verified database is
  proprietary and cannot be reused. OpenHybrid must rely on openly licensed
  datasets/custom foods and show clear source/confidence labels; does not need
  95-nutrient complexity on day one but should model optional micronutrients.
- **Sources:** <https://cronometer.com/>, <https://support.cronometer.com/hc/en-us/articles/55829140616212-Data-Sources>,
  <https://cronometer.com/features/free-nutrition-tracking-app.html>,
  <https://support.cronometer.com/hc/en-us/articles/56592706002836-What-nutrients-does-Cronometer-track>.

### Garmin Connect

- **Verified capabilities/licence:** proprietary ecosystem/app; connects to
  Garmin devices; exposes sleep score, Body Battery, stress, training status,
  training readiness (sleep, recovery time, HRV status, acute load, sleep/stress
  history), acute training load (EPOC based, weighted), HRV status, VO₂ max,
  Garmin Coach adaptive plans and structured workout creation. Existing
  OpenHybrid already integrates Garmin Connect Personal API on Android; this
  research does not assume any new Garmin API entitlement.
- **Lessons:** training readiness/load concepts are useful, but Garmin’s scores
  are proprietary and device-specific; OpenHybrid should use its own labelled
  readiness/load summaries from recorded data and never imply equivalence or
  medical validity. Training Readiness updates through the day and lists its
  inputs — our recommendation contract should do the same (input list +
  confidence + missing).
- **Limitation/differentiation:** closed platform; OpenHybrid treats Garmin as
  optional data input, keeps credentials local and supports athletes without a
  wearable.
- **Sources:** <https://www.garmin.com/en-US/blog/fitness/new-features-on-garmin-smartwatches-to-maximize-your-training/>,
  <https://www.garmin.com/en-US/garmin-technology/cycling-science/physiological-measurements/training-load>,
  <https://support.garmin.com/en-CA?faq=VOFJAsiXut9K19k1qEn5W5&productID=719696&tab=topics>.

### Intervals.icu

- **Verified capabilities/licence:** proprietary community-oriented endurance
  training platform (free; Supporter tier adds features); training calendar
  with drag-and-drop planned workouts, workout library, weekly totals,
  fitness/fatigue/form, activity analysis/interval detection, custom charts,
  zones, wellness data, power/HR analytics, OAuth2 + personal API keys,
  webhooks, upload/download FIT/TCX/GPX/ZIP/GZ, external IDs for bidirectional
  integration. API terms grant a limited revocable licence for lawful personal/
  commercial applications and allow storing/transforming API data under
  compliance. Strava-sourced data is not available via API.
- **Lessons:** drag-and-drop calendar is a strong desktop interaction; external
  IDs/upsert and explicit API scopes are good integration practices; support
  tier shows optional paid support can coexist with free core (not a 0.43
  requirement).
- **Limitation/differentiation:** central cloud service and endurance-first
  focus; OpenHybrid stays local/self-hosted with opt-in integrations and does
  not import Strava data.
- **Sources:** <https://www.intervals.icu/>, <https://www.intervals.icu/features/open-api>,
  <https://www.intervals.icu/features/training-calendar>,
  <https://www.intervals.icu/api-terms>,
  <https://forum.intervals.icu/t/api-access-to-intervals-icu/609/1>.

### TrainingPeaks

- **Verified capabilities/licence:** proprietary endurance/coaching platform;
  calendar with drag/drop, workout builder, structured strength builder,
  recurring workouts, copy/paste weeks, keyboard shortcuts, dual calendars,
  coach/athlete features, device integrations, metrics and goals. Their help
  center states nutritional functionality was deprecated in favour of
  MyFitnessPal partnership (historical calorie goals synced with MyFitnessPal);
  current athlete features page positions calendar/metrics/coach ecosystem.
- **Lessons:** desktop planning efficiency (copy/paste blocks, shortcuts, week
  controls) is worth emulating in OpenHybrid’s local editor; clear division
  between planning and completed analysis; the nutrition deprecation is a
  warning that a half-integrated nutrition add-on is worse than a coherent
  local diary.
- **Limitation/differentiation:** account/coach cloud platform; OpenHybrid has
  no coach marketplace and keeps nutrition local/integrated with no third-party
  account.
- **Sources:** <https://www.trainingpeaks.com/athlete-features>,
  <https://help.trainingpeaks.com/hc/en-us/articles/231472468>,
  <https://help.trainingpeaks.com/hc/en-us/articles/204072324-Why-can-t-I-find-my-Meals-in-my-Library-and-or-Meal-Plans>,
  <https://www.trainingpeaks.com/coach-blog/8-trainingpeaks-coaching-features-that-save-time-boost-business/>.

### Self-hosted fitness and nutrition platforms

- **wger** (`wger-project/wger`): **AGPL-3.0-or-later**; self-hosted
  workout/nutrition/weight manager, routines, diet plans with food database
  sourced from Open Food Facts, body measurements, photo gallery, exercise
  wiki, API, multi-user/basic gym management, Docker Compose, REST API; content
  data under Creative Commons per entry (initial exercise/ingredient data
  CC-BY-SA-3.0). Docker production stack includes app, reverse proxy, DB,
  cache, Celery; food DB can be large (~1 GB docs/estimates). Lessons: existing
  self-hosted nutrition trackers combine routines + food but are heavier
  multi-service stacks; OpenHybrid’s single-container + optional SQLite goal is
  lighter; must keep licence/attribution of food data clean.
  Sources: <https://github.com/wger-project/wger>, <https://wger.de/en/software/features>,
  <https://wger.readthedocs.io/en/latest/installation/docker.html>.
- **FitTrackee** (`SamR1/FitTrackee`): **AGPL-3.0-only**; self-hosted outdoor
  activity tracker (GPX/FIT/TCX/KML/KMZ/ZIP), interactive maps, statistics,
  equipment, multi-user visibility, OAuth2 PKCE API; Python/Flask + PostgreSQL/
  PostGIS in common setup. Lessons: clean outdoor-activity import/map
  presentation and OAuth2 PKCE; heavier DB requirement than SQLite for a
  single-athlete home server; OpenHybrid already has mobile GPS and maps, so
  this is a niche feature reference only.
  Sources: <https://github.com/SamR1/FitTrackee>, <https://docs.fittrackee.org/en/features/index.html>,
  <https://pypi.org/project/fittrackee>.
- **Mealie** (`mealie-recipes/mealie`): **AGPL-3.0**, self-hosted recipe
  manager/meal planner (SQLite default, PostgreSQL optional; household/group
  sharing; URL import; REST API). Lessons: household separation, simple recipe
  data entry, meal planning. Different product category (recipes, not nutrient
  intake tracking).
  Source: <https://github.com/mealie-recipes/mealie>.
- **Tandoor Recipes** (`TandoorRecipes/recipes`): **AGPL-3.0 with Commons
  Clause** (source-available, not OSI open source; sale right withheld);
  recipes with ingredient-based nutritional calculation, meal plans,
  shopping lists, many importers; official stack uses PostgreSQL. Lessons:
  ingredient-based nutrition calculation and scaling. Licence is not
  compatible with an OSI-open product if code were reused; we do not reuse it.
  Sources: <https://github.com/TandoorRecipes/recipes>, <https://docs.tandoor.dev/install/docker>.

## 3. Food data sources and licence verification

Detailed architecture is in [09-nutrition-and-food-tracking.md](09-nutrition-and-food-tracking.md).
The licence facts below are the architecture drivers and require legal review
before shipping any bundled/adapted dataset.

| Source | Verified position (2 Jan 2027) | Operational constraints | Implication for OpenHybrid |
| --- | --- | --- | --- |
| **Australian Food Composition Database (AFCD)** — FSANZ, Release 3 (Dec 2025), 1,588 foods, 58–268 nutrients | FSANZ **Data User Licence Agreement** for composition files is licensed under a licence **based on CC BY-SA 3.0 Australia**; attribution to FSANZ and share-alike of derivative works plus an additional term. FSANZ’s general site copyright page says CC BY 4.0 except noted material; composition database is specifically under the data user agreement. | Attribution + share-alike on adapted database; derivatives under same licence; limitation/disclaimer; release updates. | Australian-first generic foods; store source/release metadata and attribution; isolating an adapted AFCD subset triggers share-alike — legal review required before bundling/modifying. Prefer separate source-labelled entries and consider optional download rather than blending datasets. |
| **AUSNUT / NUTTAB** (FSANZ historical datasets) | Covered by the same family of FSANZ data user licence agreements (the agreement text lists AUSNUT 2007, AUSNUT 2011-13, NUTTAB 2010 etc. under the same FSANZ licence framework). | Same attribution/share-alike/disclaimer. | Optional legacy/survey foods; do not duplicate current AFCD entries blindly; label source/release. |
| **USDA FoodData Central (FDC)** | USDA states FDC data are in the public domain, not copyrighted, published under **CC0 1.0 Universal**; attribution/source notification requested but not required. Branded Foods data received from industry providers. API requires a `data.gov` API key; key must not be publicly exposed. Rate limit 1,000 requests/hour/IP default. | API key secrecy, rate limits, branded data caveats, research foods not for consumer guidance. | Safe CC0 core for generic foods; API key must never be embedded in the client — use server-side configurable provider or user-supplied key stored securely with disclosure; label branded vs generic provenance and data type (Foundation/SR Legacy/Branded). |
| **Open Food Facts (OFF)** | Database under **ODbL 1.0**; individual contents under **Database Contents License**; product images under **CC BY-SA** (third-party rights may also apply). API docs require custom `User-Agent`, attribution and share-alike; bulk/open data encouraged; rate limits documented at 15 requests/min/IP for product reads and 10 requests/min/IP for search; API should not be scraped for bulk access; API v3 current. | Attribution link in UI, ODbL share-alike obligations on adapted databases, User-Agent, rate limits, user-contributed accuracy/no warranty, images licence/third-party rights. | Use for optional online/barcode search via explicit consent or configured self-hosted proxy; cache per-user results with attribution; do not build a public redistributable database from API scraping; keep provenance and "community entry/verify label" warnings; avoid product images by default. |
| **Custom foods / user corrections** | User-generated, local. | Must be exportable/attributable; do not silently edit shared source data. | Local source `custom`, linked to source id for overrides; provenance shown; exclude from sync/publication unless user syncs own profile. |

Unresolved legal questions for owner/counsel (also in `18-risks-and-owner-decisions.md`):

1. Whether bundling a full/subset AFCD database in the app requires the app
   distribution (AGPL-3.0-only) to carry a share-alike notice and make the
   adapted food dataset available under CC BY-SA 3.0 AU, and how that interacts
   with AGPL distribution.
2. Whether mixing AFCD (CC BY-SA 3.0 AU) + USDA FDC (CC0) + OFF (ODbL) entries
   in one local user-facing database creates a combined/adapted database
   requiring one of those licences; safest architecture is separate source
   tables and no combined redistributed dataset.
3. Exact attribution text/links and whether OFF images will be shown at all
   (default recommendation: no OFF images in 0.43.0).
4. Whether to ship an offline food pack inside the APK/PWA precache or download
   it on demand (recommendation: optional pack stored in IndexedDB, with
   clear size/licence/date, leaving shell precache bounded).

## 4. Cross-product opportunities and differentiation

| Theme | What leaders do well | OpenHybrid 0.43 direction |
| --- | --- | --- |
| Logging speed | Hevy/Strong/Fresh set rows, previous values, auto rest, save-as-routine | Preserve existing cockpit; add no distraction in active workout; desktop editing never interrupts it |
| Progression transparency | Liftosaur explicit rules, MacroFactor evidence/check-ins | Deterministic rule IDs + Why/evidence/confidence/missing/alternatives; user accepts or edits |
| Hybrid identity | Most leaders are strength- or endurance-centric | Strength + running + conditioning/F45 + recreational motorsport with separate load/categories; no false equivalence |
| Optional self-hosting | OpenGym/Lyftr/wger/FitTrackee show demand; often multi-container or no explicit conflict UX | Single lightweight container or standalone, SQLite, WebAuthn, device pairing, entity-level sync with explicit conflicts and active-workout protection |
| Nutrition | MacroFactor trend/expenditure transparency; Cronometer provenance; Lyftr OFF integration; FLEX adjacent food tab | Optional contextual Fuel module, Australian-first open data, off-by-default online lookup, snapshot recipes, adaptive estimate only with evidence guards |
| Privacy | Many leaders require accounts/cloud, some send meal photos to AI providers | Local-first, no account/telemetry; explicit consent for any online lookup; server optional and owned by athlete |
| Desktop | TrainingPeaks/Intervals.icu drag/drop calendars and keyboard efficiency | Studio desktop shell with sidebar, calendar, multi-pane editor, master/detail History, keyboard/trackpad alternatives |
| Visual identity | Studio is already distinct and approved | Do not copy competitors; extend Studio with disciplined personalisation and real desktop composition |

## 5. Explicit non-copying commitments

- No competitor source code is imported, translated or copied; their licences
  (AGPL, Commons Clause, proprietary) are not treated as reusable assets.
- No competitor artwork, icons, screenshots, exercise animations/videos, brand
  names, copy or curated food databases are used.
- Feature ideas are implemented from OpenHybrid’s own architecture, Studio
  design language and deterministic models.
- Third-party open data (AFCD/USDA/OFF) will be used only under its licence,
  with visible attribution, provenance and legal review.
