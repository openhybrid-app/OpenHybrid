# 02 — Feature preservation matrix (mandatory non-regression contract)

**Rule:** every capability shipped in the frozen 0.42.1 candidate must remain
present, reachable and correct through every 0.43.0 milestone. No feature may
disappear, become inaccessible or require a server, account, subscription,
wearable or nutrition module because another feature is introduced. Platform
capabilities are gated by their own existing module flags. This matrix is a
release gate, not a wish list; implementation milestones must add explicit
preservation checks to the existing 104-check browser inventory and Node
suites.

Status in M0 for all rows: **Preserve (baseline)**. The “0.43 risk” column
names the only acceptable change surface; anything else is a regression.

## 1. Home, dashboards and personalisation

| Capability (0.42.1) | Canonical owner / route | Preservation obligation | 0.43 risk / allowed extension |
| --- | --- | --- | --- |
| New dashboard experience + reversible Classic Home | `settings.ui.dashboard.experience`; `js/dashboard/*`, `js/home/*`, `js/ui/customize.js` | Both experiences remain selectable; no forced migration; explicit preference wins | Personalisation additions default off / additive; keep Classic intact; new presets must resolve through same card catalogue |
| Today decision (Start/Resume/Review/rest/no plan) | `js/home/today-card.js`, `js/coaching/effective-day.js`, `js/home/home-model.js` | One primary action; date-correct partial/completed state; full-workout disclosure restored in 0.42.1 | Must remain first and unobscured by Fuel/Coach/server cards; active workout focus hides unrelated controls |
| Readiness/training brief + Why explanation | readiness owners, `js/home/*`, `js/analytics/views/view-recovery*` | Honest confidence/missing data; no fabricated score | Coaching reuses same models; nutrition never blocks training brief |
| Seven-day rail, week view, day dialog, History links | `js/home/week-strip.js`, `week-view.js`, `js/schedule/week.js` | Day detail/Back/History reachability; same dated rows | Desktop calendar is a new surface over same dated activity/schedule owners; no duplicated calendar data |
| Home quick actions (weigh-in, check-in, empty workout, log activity, past session, active fast) | home renderer + existing sheets/routes | All reachable including empty/rest states | Can add contextual Food/Coach entries only when modules enabled; do not remove or bury existing quick actions |
| Classic Home modules: weekly performance, insight, recent PRs/activity, recovery/check-in, muscle map, endurance, hybrid balance, bodyweight, volume guide | `HOME_CARDS`, `js/home.js`, module renderers | Visibility/order/reset; hidden DOM stays live in New Home where applicable | Drag/keyboard reorder + presets extend same `settings.ui` catalogue; no second card id store |
| Existing Personalise Today indicators/cards/goals/styles/nav | `js/ui/customize.js`, `js/dashboard/*` | All existing controls work; reset/Undo | Desktop card sizes/disclosure are additive preferences; defaults preserve current look |
| Studio 3.0 appearance (light/dark/AMOLED/system, 12 accents+custom, surfaces, seasonal themes, text size, reduced motion) | `js/theme/tokens.studio3.js`, `js/theme.js`, `js/ui/text-size.js`, `js/ui/motion.js`, `js/studio3/*` | One preference owner; contrast/derivation; no remote assets; reduced motion | Backgrounds/density/launcher variants extend this owner only; no new competing palette/store |
| Android launcher icons (9 existing aliases + safe switching/repair) | `Studio3LauncherIconBridge.kt`, manifest activity-aliases, `js/studio3/*` | Existing selections survive upgrade; no duplicate/missing launcher entry; failure rolls back; web preview-only | New variants must add aliases additively with migration/repair tests and emulator+device gates |
| Settings 4.0 structure (Profile card, Training/Connected apps/Appearance, Notifications, Data & privacy, About, 13 leaves + Profile, search, deep links) | `js/settings/registry.js`, `render.js`, `route.js`, `search.js` | Existing routes, aliases, search, reset/Undo, back/scroll | New leaves/anchors added additively; no duplicate Profile; no bottom-nav Settings tab |
| Home hero background | new M1 | Must not reduce readability/contrast or block Today action | Bounded hero only; remove/restore; local by default; explicit backup opt-in |

## 2. Train, workout cockpit and exercise library

| Capability | Owner | Preservation obligation | 0.43 risk |
| --- | --- | --- | --- |
| Train landing: week rail, planned preview, Choose another workout, empty workout, quick starts Run/Walk/Fast/Conditioning/Activity, Library, recent | `js/train/*`, `view-train-landing.js`, `js/workout/*` | All entry points intact; module gates respected | Do not put food/coach/server controls inside Train/cockpit; desktop editor changes draft only |
| Active strength cockpit: sticky volume/sets/time/Finish, exercise rail, one expanded exercise, previous/suggestion values, five-column set entry, warm-up/drop/superset/L-R/timed/distance/effort, rest dock | `js/workout.js`, `js/workout/*`, `js/templates.js`, `js/engine.js`, `js/set-utils.js` | Mobile logging remains highest priority; 44 px targets; no extra mandatory step; exact stored values | Desktop focus mode hides sidebar/unrelated modules; sync must never overwrite live sets; schema/migration must preserve all set shapes |
| Rest timers + native Android notifications/return | `js/timers.js`, `js/workout/lifecycle.js`, `WorkoutLiveNotification.kt`, `WorkoutReturnGate` | Notification return closes History safely, stale taps land on Train, cold-start queue, no duplicate history | Sync status/server must not intercept Back or notification return |
| Finish review → saved Studio receipt → History/Progress | finish modal, `js/session-recap.js`, `js/workout/edit-saved.js` | Performed work vs plan; no fabricated records/duration; Undo/edit semantics | Coaching accepts only as preview; never changes completed workout; offline receipt independent of server |
| Exercise library/catalogue: 163 reviewed core + 5,555 imported = 5,718 entries, 185 reviewed instruction sets, lazy load/search/filter/favourites/custom | `js/exercises/*`, `js/routines/*` | Counts/inventory intact; written instructions/technique/safety remain; no unlicensed movement media | Desktop browse improves density without duplicating catalogue or removing custom/favourites |
| Routines/folders and programme editor (Plan → Week → Day, set-plan, progression, analytics, drafts, schedule/adaptive) | `js/programs/*`, `js/progression/*`, `js/prescription/*`, `js/set-plan/*`, `js/schedule/*` | One plan surface, canonical v2 conversion, revision/undo, plan/import/export contracts | Multi-pane desktop editor edits same draft/transactional commit; no second editor store; no auto write from coaching |

## 3. History, running, conditioning and motorsport

| Capability | Owner | Preservation obligation | 0.43 risk |
| --- | --- | --- | --- |
| Primary History destination (five-item default) + optional four-item History action + Classic overlay compatibility | `js/activities.js`, `js/activities/*`, `js/navigation/*`, `js/dashboard/view.js` | Exact record destination; persistent five-item dock active state; list/calendar/search/filter; same-date strength/run distinct; Back/Forward/scroll; four-item header action preserved; Classic unchanged | Master/detail desktop layout uses same rows/models; no duplicate History surface or new date rules; no sixth/seventh mobile tab |
| Activity detail/edit/delete+Undo/repeat/share/export; exact provenance | `js/activities/activity-detail.js`, `activity-share.js`, `edit-saved.js`, `manual-activities.js` | Stable identities, provenance, same-record corrections | Sync maps same identities/tombstones; no auto-merge of same-day duplicates |
| Running: native GPS, manual/walk entries, FIT import, pace/distance/time/splits/best efforts; 25 metric details/projections | `js/gps/*`, `js/run-logger.js`, `js/analytics/running-detail.js`, `best-efforts.js`, `js/state/run-sessions.js` | Running scope parked for expansion; all shipped behaviour preserved | No new running feature scope; sync/desktop may read existing running models only |
| Maps/routes: offline SVG/Route default, Hidden, OSM tile consent, CSP exact host, overlays/laps/gaps | `js/map/*`, `js/ui/route-map.js`/map loader, decisions docs | No external request before consent; CSP remains strict; map privacy preference unchanged | No new location data leaves device (sync encrypted/HTTPS, opt-in; never include map tile data) |
| Conditioning/F45/HIIT/functional + walking/cycling/swimming/other activities | classification + `js/activities/*` | Canonical categories; sRPE once; unknown effort stays unknown | Nutrition/coaching may consume duration/load but not alter classification or duplicate activity |
| Motorsport/enduro | canonical classification (motorised) | Separate from human-powered load/distance; duration/sRPE/provenance | New dashboards/coaching must keep motorised separate; no reclassification |

## 4. Progress, analytics, recovery and body data

| Capability | Owner | Preservation obligation | 0.43 risk |
| --- | --- | --- | --- |
| All nine Analytics categories (Overview, Strength, Load, F45/Conditioning, Running, Recovery, Body, Motorsport, Consistency) + nine-area picker | `js/analytics/views/*`, `js/analytics/*`, 0.42.1 remediation browser check | Every category reachable in New shell at mobile/desktop/200%; picker keyboard/ARIA reflow | Desktop larger charts/side-by-side comparisons use same models/charts; no collapse of reports |
| Detailed Progress reports: Strength/Records/Volume/Gym performance/exercise/muscle/set effort; Running metric/performance/projections; Recovery & load/all recovery metrics/trends; Bodyweight/Measures/photos/Fasting; Reviews Week/Month/Year; Compare/Share/Customize Progress | canonical detail views and models | All report routes remain reachable from New; exact dates/range carry across; data provenance/labels honest | Nutrition band adds to Progress without replacing bands or forcing module on; coaching reads reports but does not fork calculations |
| Recovery, readiness, training load, readiness bands/limits, hybrid balance, volume guide | `js/analytics/readiness.js`, `scoring/*`, `metrics/training-load.js`, `hybrid-balance.js`, `volume-guide.js` | Confidence/limiting signal; unrated never zero; no hidden physiological claims | Coaching consumes these; nutrition adherence optional input; health data never sent automatically |
| Bodyweight, measurements, body composition, photos, fasting analytics | `js/metrics/bodyweight.js`, `measurements.js`, `js/photos/*`, `js/fasting/*` | Exact canonical units, edit/delete+Undo, photo export/import, fasting module independence | Nutrition integrates by reading same weight/measurement owner; no duplicate targets; fasting remains independently usable |
| Charts and missing-data semantics | `js/analytics/charts.js`, shared models | Range/unit/basis; estimates labelled; gaps/zero/missing distinguished; text alternatives; table fallback | New nutrition/coaching charts reuse chart toolbox; no second chart implementation or unlabeled estimates |

## 5. Connected services, portability, Android and app shell

| Capability | Owner | Preservation obligation | 0.43 risk |
| --- | --- | --- | --- |
| Garmin Connect Personal API | `js/garmin.js`, `GarminPersonalApiClient.kt`, `GarminCredentialStore` | Credentials in Android Keystore, excluded from backups; provider units separate; existing review/permission status | Server/sync must never receive or store Garmin credentials or call Garmin on its own; optional sync of imported records only after local processing |
| Health Connect (read-only) | `HybridHealthBridge`, `js/health/*`, WorkManager worker | Field permissions/status distinct; no legacy VO2 ingestion; disabled module cancels jobs | No new permissions; coaching reads existing normalized values and marks missing |
| FIT import/diagnostics, activity matching/reconciliation | `js/portability/import-fit.js`, `js/fit/*`, `js/activities/recording-reconcile.js`, `scripts/diagnose-fit.mjs` | Idempotent imports, stable archived keys, no invented exercises; local diagnostic privacy | Sync transfers imported/attached recording entities with stable IDs; no duplicate History rows after restore/sync |
| Manual activity/measurement/workout CSV import/export, plan JSON/OpenGym import | `js/portability/*`, `js/programs/*` | Round-trip, limits, error reporting | Extend exports additively for nutrition/coaching if appropriate; old files still accepted; new fields optional |
| JSON/encrypted full backup, merge/replace, restore categories, split storage, recovery gate, Android mirror, auto-backup, WebDAV backup | `js/state/*`, `js/portability/*`, `settings/backup-sheets.js`, Android bridges | No silent discard; validation/recovery/Undo; credentials/passwords never in backups; `MAX_IMPORT_BYTES` guard respected; encrypted format stable | New domains included in validation/merge/restore/backup coverage from introduction; sync credentials and server metadata excluded; server-side backups separate and documented |
| Onboarding/required sex gate/welcome restore | `js/onboarding.js`, `js/profile/sex.js` | Required explicit sex choice; legacy null prompts; no auto-assign/bypass | New modules/presets never bypass profile gate or create default credentials |
| `/demo` isolation | `js/demo/*`, `js/demo/isolation.js` | Demo storage/IndexedDB isolation unchanged; no real data | Prototype/docs stay outside demo and runtime |
| Offline/PWA install/update/precache/staged allowlist/CSP/native trusted origin | `sw.js`, `scripts/gen-precache.mjs`, `stage-web-root.mjs`, `_headers`, `index.html`, Android | Offline launch/reload/update; no remote scripts/fonts; generated precache not hand-edited; docs excluded | New files registered + precached only after generation; optional server never required for install/launch; local-first remains default |
| Android lifecycle/permissions/Back/safe areas/notifications/GPS service | Kotlin host + JS bridges | Same app, trusted origin, no new permission without review; Back/focus/safe-area behaviour | Pairing/background sync/photo picker/barcode scanner need explicit Android permissions/privacy review and physical tests |

## 6. Explicit 0.43.0 invariants

1. **Existing navigation is preserved:** New default is five items **Home | Train | History | Analytics | Plans**; the reversible four-item mode (Home | Train | Analytics | Plans + persistent History action) and Classic (Home | Train | Progress | Plans) remain. History stays the genuine primary exact-record destination in five-item mode; Settings stays Home gear. No sixth or seventh permanent mobile tab is added; Fuel and Coach are contextual.
2. **One calculation owner per metric.** Nutrition targets/estimates are new owners; coaching emits explanations referencing existing owners; renderers never compute facts from DOM.
3. **No compulsory account/server/network.** Standalone PWA and Android APK work with zero server configuration; all new modules are optional and disableable; disabling hides surfaces but never deletes data/history.
4. **Active workout is sacred.** No sync operation, coaching action, recipe edit, background/customisation change or desktop plan edit may overwrite or modify an in-progress workout or completed workout without an explicit user action on that record.
5. **No fabricated data.** Missing nutrition/activity/recovery inputs remain missing; estimates labelled; no medical diagnoses; first-ever lift never a PR.
6. **Data ownership stays portable.** Nutrition, coaching decisions, personalisation metadata (where opted in) and sync profiles are included in validation/export/import/merge/restore with honest partial-failure reporting; sync remains disconnectable and backup/restore works without any server.
7. **Licensing/attribution is visible.** Any food data source displays attribution and provenance in-product and in `NOTICE.md`/`LICENSES/`; no copied competitor artwork/code/media/database.

## 7. Preservation evidence required per milestone

| Milestone | Preservation evidence (minimum) |
| --- | --- |
| M1 Personalisation | Existing Studio 3.0 appearance/launcher/navigation-mode tests + 104-check inventory subset for Home/Analytics/Progress/Settings/Train/History/Plans/four-item mode/Classic; existing 0.42.1 remediation suite; new background/card preset tests; contrast audit; Android icon JVM/instrumented + physical gate |
| M2 Desktop/tablet | Full 104-check inventory at mobile widths; new desktop browser checks at 1024/1280/1440/1920/2560 + 200% text; tablet 768; History/Analytics/Plans/Train/Settings preservation; performance baseline |
| M4 Nutrition | Existing fasting/bodyweight/measurements/recovery/Progress/Fasting/Analytics tests; nutrition unit/model/migration/import/merge/restore/browser checks; optional module off state has no new Home clutter; permission/network tests; attribution checks |
| M5 Coaching | Existing progression/target/readiness/Today/brief tests; rule unit tests with fixtures; invariant that accept/dismiss never mutates programme/completed workout/targets; no-coaching-data state; existing 104-check inventory |
| M3 Self-host/sync | All standalone/mobile checks with server absent; full existing backup/merge/restore/WebDAV/encrypted tests; sync protocol/server unit+integration+security tests; Android/two-client conflict tests; restore/disaster recovery tests; cross-profile isolation checks |
| M6 Integration | Full `npm run preflight` + Android verification + new browser checks; performance on large multi-year fixtures; accessibility/reduced-motion/200% sweep; backup/export/restore round-trip for all domains; offline/server-disconnected parity |
