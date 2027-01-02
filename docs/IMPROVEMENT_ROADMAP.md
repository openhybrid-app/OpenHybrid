# OpenHybrid product improvement roadmap

*Canonical delivery view for the public repository. Detailed historical
engineering decisions remain in `docs/ARCHITECTURE_DECISIONS.md` and
`docs/ENGINEERING_CONTRACTS.md`; this page is not a parallel tracker.*

## Current delivery view

The current production release is **0.42.0** (Athlete Dashboard public beta),
schema v24, with local-first training data, 104 real-Chromium product checks,
552 declared navigation intents and a staged production allowlist. No stable
1.0 acceptance is claimed.

**Delivered 0.42.0 (Athlete Dashboard):** production personalised Today with
Training Brief, Why and readiness; seven-day activity strip with state/
duration/multi-session detail; configurable indicators/cards; five-item
navigation (`Home · Train · History · Analytics · Plans`) with exact History
overlay and four-tab alternative; Personalise further and Studio 3.0 theme/
accent link; nine-area Analytics (Overview, Strength, Load, F45 & Conditioning,
Running, Recovery, Body, Motorsport, Consistency) with range presets/completed
weeks/custom dates, previous/next/latest, selectable series, aligned
previous-period comparisons, readable measured charts, accessible tables/method
notes, point drilldown and focus/Back restoration; interactive muscle map with
direct/indirect credits and exercise contributions; actual rep goals from
qualifying observed working sets with estimated 1RM/legacy `prGoals` separate
and read-only; fresh-install New default, existing-install Classic with
dismissible once-only introduction, immediate reversible switching and `/demo`
New; portable goals/layout transfer with opt-in layout restore and reset
preserving training/goals; strict fail-closed strength-goal validation (R16–R18)
across replace/merge/transfer/archive/snapshot/mirror/split/rollback; preserved
0.41.2 canonical activity/training-integrity accounting, 0.41.1 Smarter Workout
Logging & Interactive Maps, 0.41.0 Advanced Programming & Progression, Studio
3.0 and earlier features on schema v24. Release commit
`b9caeeaedeca5c16a23a85d497e6d12d7f9b4d7a` (PR #46 squash merge from approved
head `e9284f43`; tree parity `5a2294b52073014dd0f9c1a9ddb9bc51fc25211f`), annotated tag `v0.42.0` (tag object
`523e919252e82b0d02dac5d37405eb58b4e2532f`), build `b55954c7f0338`, cache
`openhybrid-v122-merge-h52cfaeb4241d`, production Worker
`0f73d73d-d425-4e69-8eae-1b2831f16662` (previous `54807a1b` preserved). Public
GitHub pre-release publishes `OpenHybrid-0.42.0.apk` (5,134,827 bytes; SHA-256
`38ca64e493d11453e3c03ea116bee484a92967e4da93677638345ff8f684df4a`) and
`SHA256SUMS.txt`; private AAB (6,138,454 bytes; SHA-256
`b84dc74881e60e82b5f58e7a33521a9e60035ac3399f5adbb1bbb673a0fe47ac`) stays
private. Verification: exact-head PR checks all green (5,000 Node tests;
104/104 Chromium; Android unit 99/99, lint 0/88, instrumentation 29 tests 0
failed + restart/upgrade 5/5, signed upgrades, WebView; live production
acceptance, PWA fresh/offline/upgrade and independent download verification).
Physical Pixel 8 Pro and live Garmin/Health Connect validation remain separate
post-release owner manual gates. Evidence: `docs/release-notes/0.42.0.md`,
`docs/release-0.42.0/` (including live production gallery), and
`docs/design/athlete-dashboard-0.42/phase-b/`.

**0.43.0 — The Personal Athlete OS (owner-approved 2 January 2027; in development):** M0 discovery, architecture, research, interactive prototype and real-browser visual evidence were reviewed; M0 review corrections R1–R4 and owner decisions D1–D19 are recorded in [`docs/design/athlete-os-0.43.0/M0-REVIEW-CORRECTIONS.md`](design/athlete-os-0.43.0/M0-REVIEW-CORRECTIONS.md) and [`18-risks-and-owner-decisions.md`](design/athlete-os-0.43.0/18-risks-and-owner-decisions.md). The approved programme consolidates M1 personalisation/visual customisation, M2 desktop/tablet optimisation, M3 optional self-hosted sync, M4 opt-in nutrition, M5 deterministic coaching, M6 cross-feature integration/quality and M7 deferred README/release preparation. Navigation preserves the existing New five-item default (Home | Train | History | Analytics | Plans), optional four-item mode and Classic. The frozen 0.42.1 candidate (PR #48) remains untouched. No production 0.43.0 feature is claimed delivered until its milestone passes verification and owner review.

**Provisional future directions (not part of 0.42.0):** season planning and long-term athletic goals; connected health data centre. 0.43.0 workstreams above are approved for the current development programme; M7 README simplification and release preparation are deferred until the product is stable.

**Delivered 0.41.1 (Smarter Workout Logging & Interactive Maps, preserved):** honest
structured working-volume accounting and readable conventions; live card
working/previous volume and progress plus immediate totals; independent
warm-up/working numbering and equipment-disambiguated rail names; honest
equipment-rounded drop sets; multi-select exercise picker staging/reorder and
one-save add; previous-tap fill on untouched sets; active/finish/history volume
breakdowns with jump-to-card; independent warm-up/working rest preferences and
final-set rest suppression; accessible rest dock and structured-segment
rehydration; empty-workout actions; consent-gated interactive activity maps
(offline SVG/Route-only default, Hidden, device-local one-time OpenStreetMap
tile consent with revocation, exact `tile.openstreetmap.org` host, overlays/
legends, markers, direction cues, laps, full-screen/reset and chart sync,
gap/pause/outlier breaks); chart zero/break/clipping geometry and source-aware
cadence normalisation; 5,718-exercise catalogue revalidation; signed Android
0.41.1/1663 release and verified production Worker deployment. Physical Pixel
8 Pro and live Garmin/Health Connect acceptance remain post-release manual
gates. Evidence: `docs/release-notes/0.41.1.md`, `docs/release-0.41.1/`,
`scripts/map-route-browser-check.mjs`, `scripts/logger-release-browser-check.mjs`.

**Delivered 0.41.0 (Advanced Programming & Progression, preserved):** completes the
approved M4–M8 loop on top of the consolidated M1/M2/M3 foundation: Studio 3.0
target/set-plan/policy/training-max sheets and Settings Training → Progression
rows; canonical v2 structured plans with per-set targets/roles/rest/tempo/
effort/notes, structured segments, repeated block identities and percentage/
training-max/relative loads; dated append-only training-max manager and deload
rules; weekly preview/analysis checks; occurrence-keyed sessions, immutable
resolved snapshots and structured segment logging; unified deterministic
recommendations with transparent Why sheet and session-scoped overrides;
explicit reduced-training context markers; truthful one-set-equivalent /
segment-once accounting, primary-segment PR/e1RM, progression history and
additive CSV columns; additive schema v24 migration, validation, merge,
split-storage, backup/restore and plan-JSON portability; 98 real-Chromium
checks and signed Android 0.41.0/1662 release. Physical Pixel 8 Pro and live
Garmin/Health Connect acceptance remain post-release manual gates. Evidence:
`docs/release-notes/0.41.0.md`, `docs/release-0.41.0/`, `tests/advanced_programming_data.test.js`,
`scripts/advanced-programming-browser-check.mjs`.

**Delivered 0.40.0 (Studio 3.0, preserved):** the approved B.1 production layer in
`css/studio3.css` replaces legacy gradients, heavy outlines and oversized
headings across live destinations with flat tone-separated surfaces, compact
sentence-case hierarchy, one primary action, quiet controls and readable
charts/ledgers. Appearance & Personalisation adds live preview, Follow
system/Light/Dark/true-black AMOLED, surface style, twelve curated accents plus
custom colour, Customise Home, App icon and Seasonal themes. Android provides
nine original `activity-alias` launcher icons targeting `MainActivity` directly
with API 33+ atomic switching, verification, serialisation, rollback and launch
repair; web/PWA is explicitly preview-only. Seasonal themes are off by default,
never change launcher icons and suppress during active workouts/GPS. Daily
readiness is protected above Today with honest no-data/limited states; the
weekly calendar is pinned directly beneath Today; grouped Studio 3 controls and
Customise Home share one canonical order/visibility source without disturbing
Progress layout preferences. Active-workout completion uses a persistent
identity guard for exactly-once logging across manual/one-tap/RIR and
independent L/R sides; typed drafts debounce, flush on hidden/pagehide, remain
session-scoped and cancel/blur safely on discard or finish. English UI uses
Program/Programs with stored identifiers preserved. Schema remains v23 with no
migration or new persisted field; malformed imported appearance preferences are
sanitised and device-local launcher choice is not backed up or synced.
Evidence: `docs/design/studio-3.0/`, `docs/design/studio-3.0/phase-4c/`,
`docs/release-notes/0.40.0.md`; verified by `npm run verify` (4,592 Node
tests), 96 real-Chromium product checks, Android unit/lint/instrumentation and
signed release verification, local signed 0.39.0 → 0.40.0 emulator upgrade,
production deployment checks and all exact-head CI/security gates. Public
release: PR #32 squash-merged at `50ac3672`; annotated tag `v0.40.0`;
production Worker `e5536e0f-6c23-4c21-869e-b07afb117a7c` serves build
`bf6a12e927efd` / cache `openhybrid-v122-merge-hd900c0c36b21`; GitHub
pre-release publishes `OpenHybrid-0.40.0.apk` (`4,672,477` bytes; SHA-256
`86096b091878c1f4077e0e5e4d51d15d378a65bbe0c72aaf484c1fe139c4af25`) and
`SHA256SUMS.txt`; AAB retained privately. Physical Pixel 8 Pro acceptance and
live Garmin/Health Connect validation remain post-release manual gates.

**Delivered 0.39.0 (Phase 4B + Studio 2.0, preserved):** Phase 4B adds one pure read-only
EffectiveDay resolver and shared DayDisposition consumed by Home, Today,
coaching, notifications, Train/cockpit, Weekly Review, strength insights and
the week strip. It closes baseline bypass by recent RPE entries, deload/rest
push copy, fragmented deload truth, moved/skipped/overridden-day
contradictions, adapted/return context and weekly-review adherence using
schema v23 with no persisted fields. Studio 2.0 adds one semantic token and
inline-SVG design layer, mobile bottom nav → tablet rail → desktop persistent
sidebar with Settings category rail, responsive Home/Train/cockpit/Progress/
Plans/History/Library/Settings/onboarding surfaces, desktop master-detail
History and Exercise Library, ≥44px targets and 200% text reflow. Final review
fixed two pre-existing D3 tap-map rows (Recovery Trends Back parent/label and
Share Studio observation root), hardened the restore browser wait and
stabilized the set-row reload hydration wait. Evidence:
`docs/design/studio-2.0/`, `docs/design/phase4b-daily-coaching-correctness/`,
`docs/release-notes/0.39.0.md`; verified by `npm run verify` (4,574 Node
tests), tap map 61/61 origins with 0 defects, backup-import/set-row browser
checks, Studio gallery/matrix/contrast/performance/resize/phase3 rehearsal,
96 real-Chromium checks and all exact-head CI/security gates. Production
acceptance passed 29 web assertions (557/560 asset parity, zero mismatches),
12 installed 0.38.0 → 0.39.0 PWA upgrade assertions, 27 release acceptance
assertions, 81 demo isolation assertions and 60 Phase 3 feature/regression
assertions. Signed Android 0.39.0/1659 artifact verified (package, targetSdk
36, non-debuggable, project certificate, compiled Garmin markers, embedded
runtime, 21 executed instrumentation tests + 3 design-skipped phases, and
signed 0.38.0 → 0.39.0 emulator upgrade with preserved markers and 0 fatal
exceptions).

**Delivered Phase 3 (0.38.0, preserved):** adaptive planning and workout flexibility as
local, deterministic, offline capabilities on schema v23 with additive settings
(`schedulePreferences`, `substitutions`), equipment-profile fields and optional
session metadata only. It adds Schedule & missed sessions with availability/
fixed-commitment/rest-day awareness, reason previews, complete-today/move/shift/
skip/keep options, individual edits and Undo (never rewriting completed weeks/
history or advancing progression for a missed session); multiple maintained
training environments with temporary or persistent gym switching, machine/
bench/seat setup notes, increments, preferred substitutions and completed-set
`equipmentProfileId` context while legacy unstamped sets remain compatible (no
GPS); ranked substitutions with honest differences, own-history or conservative
starting-load guidance, saved preferences/exclusions and preserved completed-set
identity; Fit to time (15/20/30/45/60/custom minutes) with deterministic before/
after preview, pin/priority compound protection, no intensity increase, honest
impossible-window refusal and `adapted` session metadata through completion/
status/history; optional finish-review Keep useful changes with today-only,
this-routine, future-occurrences (built-in fork) and remaining-programme-week
scopes and Undo; deterministic offline Quick builder (regenerate without
writing; start one independent session or save routine); and optional Return
after a break using shared thresholds and dated app-origin evidence with resume/
reduce weights/reduce sets/lighter session/repeat week/manual adjust and no
medical claims or template/history rewrite. Production `/demo` includes three
synthetic gyms and phase 3 surfaces with isolation intact. Evidence:
`scripts/phase3-adaptive-browser-check.mjs`, `scripts/phase3-release-rehearsal.mjs`,
`scripts/phase3-workflow-metrics.mjs`, `docs/design/phase3-adaptive-planning.md`,
`docs/design/phase3-workflow-metrics.json`,
`docs/design/phase3-standard-workflow-metrics.json`, `docs/screenshots/phase3-adaptive/`
and `docs/release-notes/0.38.0.md`. Verified by 4,495 Node tests, 91/91 local
real-Chromium checks (1,135.3 s), 40 rehearsal assertions, production deployment
and acceptance (29 web verification, 60 Phase 3 feature, 81 demo and 134 Phase 2
regression assertions), 20 live production screenshots reviewed, Android unit/
lint/instrumentation and signed artifacts, and signed public 0.37.1 → 0.38.0
in-place upgrade.

**Delivered Phase 2 (0.37.0 + 0.37.1 hotfix):** optional Strength / Hybrid /
Running / Custom training experiences over the *existing* preset-owned module
switches and Home/Progress layouts, configured during onboarding focus or
Settings → Training → Modules and reversible through a saved Custom snapshot;
presets are separated from connected health and never change provider
connections, credentials, permissions, history or native background schedules;
individual module/card customisation refreshes the Custom snapshot and moves an
active preset to Custom, with an idempotent active Custom selection and a
distinct **Restore previous layout** action; existing profiles are never
rewritten or forced onto a preset on upgrade. Health-off gates JS sync and
native Android WorkManager scheduling/workers for Garmin and Health Connect and
resumes on explicit re-enable. Workout logging adds presentation-only Standard
/ Focus / Compact views over one live session (Focus keeps current exercise,
next set, previous performance and rest; Compact shows denser rows; switching
mid-workout preserves drafts, completion, paused rest, scroll and calculations
across 320/390/412px and 200% text), select-on-focus and Enter advancement
including independent L/R sides (side drafts preserved), equipment-aware weight
suggestions for configured bars/plates, dumbbells, machine stacks, bands and
independent side rows in Set options, and immediate live-total/PR refresh after
correcting a completed set. Backup restore preserves preset, Custom snapshot,
workout view and health preferences. The **0.37.1 hotfix** keeps routine-session
Standard-view header controls inside the exercise card at narrow widths and
200% text. Demo mode demonstrates presets, views and weight choices with
isolation verified across preference changes, refresh, Reset/Exit, workout
completion and offline reload. Evidence:
`scripts/phase2-experience-browser-check.mjs` (in the 91-check inventory),
`tests/experience_presets.test.js`, `tests/workout_presentation.test.js`,
`tests/phase2_reliability.test.js`, `scripts/phase2-workflow-metrics.mjs`,
`docs/design/phase2-personalisation.md` and
`docs/screenshots/readme/README.md`.

The canonical repository and security/CI baseline are established on the public repository; production web at
`https://openhybrid.app` runs 0.40.0 (build `bf6a12e927efd`, cache
`openhybrid-v122-merge-hd900c0c36b21`, Worker version
`e5536e0f-6c23-4c21-869e-b07afb117a7c`, deployed 25 Dec 2026 from verified
`main@50ac3672e1d8507f74803e8bebcc75eed3de35cb`, annotated tag `v0.40.0`). The
signed Garmin-enabled **Android 0.40.0 — Studio 3.0** APK is published as GitHub
pre-release `v0.40.0` with checksums and release notes; the AAB remains
private. The 0.39.0 (`v0.39.0`), 0.38.0 (`v0.38.0`), 0.37.1 (`v0.37.1`),
0.37.0 (`v0.37.0`) and earlier 0.36.1/0.36.0/0.35.0/0.34.0 releases are
preserved unchanged. Physical-device acceptance, live Garmin/Health Connect
validation and store-oriented legal review remain post-release/open gates.
Official support/contact channels (`contact@`, `support@`,
`security@openhybrid.app`) and optional Support OpenHybrid
(`https://ko-fi.com/openhybrid`) are centralised in `js/support.js` and
`SUPPORT.md`; links open externally only when selected.

**Delivered Phase 1 (0.36.0) and hotfix (0.36.1):** isolated interactive public
demo at `/demo` and Welcome `Try Demo` (deterministic fictional 16-week athlete,
per-tab proxy-isolated localStorage/sessionStorage and namespaced IndexedDB,
fail-closed initialisation, blocked native bridges/services/GPS/network writes,
Reset/Exit/Get started controls, offline shell, 320px/200% responsive strip and
Escape/focus handling); production edge `_headers` CSP with HTTP
`frame-ancestors 'none'` plus framing/nosniff/referrer protections and
`_redirects` `/demo` route; Android cold-launch inset guard; dev-only
`types.d.ts` excluded from shipped assets; dev-only `jsdom` 28.1.0 / `parse5`
8.1.1 (`npm audit` 0); GitHub Releases publish only signed APK +
`SHA256SUMS.txt` (AAB verified privately); 0.36.1 hotfix restores production
`/demo` offline/reload under Cloudflare's `/index.html` -> `/` 307 redirect.
Verified by local `npm run verify` (4,406 Node tests), full local preflight
(89/89 real-Chromium checks), exact-head GitHub CI for PR #16/#17, Android
unit/lint/signed release verification, connected instrumentation (20 passed, 3
design-skipped restart phases), final APK emulator launch, populated emulator
upgrade from public 0.35.0, anonymous production `/demo` acceptance and
performance comparison vs 0.35.0 with no material regression. Cloudflare Web
Analytics automatic injection was disabled by the owner; production `/` and
`/demo` responses verified no beacon reference and strict CSP remains in place.

**Released Settings 4.0 public beta (0.35.0):** owner-approved on 23 December
2026 and deployed to production web at `https://openhybrid.app` plus GitHub
pre-release `v0.35.0` (annotated tag on `main` release commit
`317cf0fde80c5b7c106f3a7becd2124af868c41e`, Android `versionCode 1651`, schema
v23 unchanged). Settings 4.0 delivers direct single-leaf landing rows, About
installed-version panel, complete direct validated numeric/date/duration/time
controls, compact equipment grid and full-width fields, provider-aware connected
services, grouped notifications permission/status, trimmed data notes with
previous-import actions hidden until available, ranked search with provider
detail results, and navigation/focus fixes. Verified locally by `npm run verify`,
full `npm run preflight`, Android Gradle/emulator checks, a signed upgrade smoke
from public 0.34.0 and exact-head GitHub CI; production assets/APK were verified
after deployment/download, and release notes are in `docs/release-notes/0.35.0.md`.

## Delivered foundations

| Area | Scope |
| --- | --- |
| Plans | 58-program catalogue, weekly training calendar, executable workout copies, independent weekly layouts, progression hierarchy, hybrid activities and plan analytics |
| Exercises | 163 canonical exercises plus ~5,555 catalogue entries, 185 reviewed instruction sets, 19-muscle anatomy map and exercise analytics |
| Workout | Studio active cockpit, overlay rest dock, pause/resume, native Android notifications, canonical finish review, work set/RIR/RPE logging and independent sides |
| Settings | Settings 4.0: Profile summary card and dedicated Profile editor, searchable 13-page directory with direct single-leaf rows, focused Progression, direct validated numeric/date/duration/time entry, equipment grid, provider-aware connected services, grouped notification permissions, Backup → Restore & import, About version/build/support |
| Progress & recovery | Strength/running analytics, body composition, recovery intelligence from personal baselines, hybrid training load and muscle load |
| Data & portability | Schema v23 additive migration, encrypted OHB/JSON backups, CSV/FIT/plan/routine import-export, restore previews, local Android mirror and WebDAV optional backup |
| Android | Tight WebView shell, GPS background run recording, Health Connect read-only fields, native notification/rest/reminder support, optional Garmin Connect Personal API bridge behind a build flag |

## Active engineering priorities

1. **Device validation:** post-release physical Pixel 8 Pro acceptance for
   0.40.0 Studio 3.0 appearance, launcher-icon switching, active-workout/rest/
   GPS continuity, insets/cutout/keyboard, notifications/lock-screen/OEM
   behaviour and live Garmin/Health Connect behaviour.
2. **Release reliability:** maintain the protected `main` checks, Dependabot
   and security scanning, signed release provenance, checksums and rollback
   capability (previous production Worker version and preserved candidates).
3. **Accessibility and quality:** continue keyboard/focus, 320/390/412px and
   200% text audits; keep browser and Android regression gates green.
4. **Documentation and legal:** maintain architecture/contracts and have
   privacy/terms drafts reviewed before any store submission.

## Real device gate

Physical Android sensors, permissions, alarms, notification behaviour and
Garmin/Health Connect account validation remain human/device gates; automated
CI and emulator tests do not substitute for them. Device checklists are under
`docs/android-*`.

## Proposed release sequence

The following milestones are planning targets from the 0.33.1 baseline.
Existing [product decisions](../PRODUCT.md), [versioning rules](versioning.md)
and [release gates](DEPLOYMENT.md) still apply. A proposed milestone does
not authorise implementation of parked features, publication or deployment.

**Version reconciliation (25 December 2026):** actual public releases continued
the pre-1.0 public beta — `0.34.0`, `0.35.0`, `0.36.0`, `0.36.1`, `0.37.0`,
the `0.37.1` layout hotfix, **0.38.0** Adaptive Planning & Workout
Flexibility, **0.39.0** Daily Coaching Correctness & Studio 2.0 (which
includes merged Phase 4B without a separate 0.38.2 release) and **0.40.0**
Studio 3.0. The
`1.1.0`–`1.38.0` labels in the older planning tables below were placeholders
from the 0.33.1 baseline, not a claim that stable 1.x releases started. Phase 2
combined the "Choose how much to see" and "Log comfortably" outcomes in the
released **0.37.0** public beta and its **0.37.1** hotfix; Phase 3 delivered
adaptive scheduling, environments, substitutions, time-fit, retention, quick
builder and return-after-break in **0.38.0**. Later rows remain pre-1.0 planning
targets to be renumbered when scheduled; `v1.0.0` stays reserved for the first
complete stable public release after the approved readiness gates.

An athlete should be able to open the app, know what to do today, log it offline and understand what to do next. Every release should improve one of those steps or make the record safer to keep. Someone who only lifts should still recognise the app after nutrition, watches and coaching arrive.

### Launch the current app

**First public build · v0.33.1 pre-release.** Target the existing feature set as soon as the signed APK passes verification. No planned feature is a launch dependency. Use this exact number only if the approved main commit still declares 0.33.1, the tag is free and the signed build can upgrade supported installations. If runtime fixes or a higher Android version code are needed, use the next valid patch, expected v0.33.2. Never overwrite an existing tag.

| Step | Evidence required before publishing |
|---|---|
| 1 · Establish the release identity | Confirm the public package name, signing certificate, Android version code and intended Garmin capability. Check compatibility with previous personal builds separately. Document backup and restore before any change of signing identity. |
| 2 · Test what people will download | Verify the release APK, install it on a physical Android device and test an upgrade where supported. Check onboarding, offline logging, screen-off rest, resume, finish, GPS, backup and restore. Test Garmin linking on the enabled build and normal use without linking. |
| 3 · Publish one clear download | With owner approval and the release gate enabled, publish the verified signed APK, checksum, known issues and installation instructions. Update the README and website download link after confirming the asset is accessible. Verify the installed version matches the notes. |
| 4 · Learn from the first week | Invite reports on installation, first workout, confusing screens, data integrity and battery use. Prioritise fixes over new functionality. Use a patch pre-release for installed-user fixes. |

**First stable release.** After the initial public test, publish v1.0.0-rc.1 once launch issues have been addressed. Test the candidate for a full training week and ship v1.0.0 when the core checks pass. Repeat candidates if necessary. All feature releases follow stable. This keeps one simple version sequence.

### Release decisions

| Channel | When users receive it |
|---|---|
| Web | Each numbered milestone after verification and manual deployment. An Android-only milestone can leave the web experience unchanged. |
| GitHub pre-release | v0.33.1 or the required next patch, then corrective pre-releases only until the stable candidate. |
| GitHub release candidate | v1.0.0-rc.1, followed by rc.2 and later candidates only if fixes require another test. |
| GitHub stable | v1.0.0, then every completed minor release, starting with v1.1.0 and v1.2.0. Each row after 1.0 gets its own release when accepted. |
| Patches | Publish a patch for a shipped fix that affects installed users. Preserve the channel of the affected release. Ship data loss, security, upgrade and workout-blocking fixes as soon as verified. Web-only corrections can go straight to the web with a changelog entry. |

**Publish each accepted minor version after 1.0.** The version after 1.9.0 is 1.10.0. Reserve the last digit for fixes. A minor milestone describes a finished user outcome. Integrate related work on a branch so a single milestone can contain several reviewed changes. If production changes land separately, follow the repository version rules and update this table to the actual shipped numbers.

The signed Android **0.40.0 — Studio 3.0 Public Beta** is the current published
GitHub pre-release (`v0.40.0`); the earlier 0.39.0, 0.38.0, 0.37.1, 0.37.0,
0.36.1, 0.36.0, 0.35.0 and 0.34.0 releases remain preserved. Its release notes
record the outstanding post-release device/live-testing and legal gates. Play
Store publication remains paused, AABs stay private, and the roadmap itself
authorises no further deployment or publication.

### Rules that keep the app small

1. **Protect the default experience.** Keep Home, Train, Plans and Progress as the primary destinations. One main action on Home. No extra mandatory onboarding, new permanent tabs or extra taps to start a planned workout, complete a normal set or resume after interruption.
2. **Reveal detail where it helps.** Put an alternative on the exercise, a schedule conflict on the calendar and “save these changes” in the finish review. Keep advanced controls behind an explicit choice. A default screen addition must replace or consolidate something already there.
3. **Use one workout record.** Focus mode, text, voice, wearables, AI and imports all use the same validation, logger, history and progression rules. Corrections recalculate derived results. No duplicated volume or invented timestamps.
4. **Make optional features genuinely optional.** Hide inactive modules across navigation, cards, prompts and reminders. Preserve records and export access. Stop background work when disabled. Load heavy media, scanners and integrations on demand. No account, sensor or network required for core training.
5. **Protect existing users.** Preserve their layout, plans and preferences during upgrades. Offer presets on demand. New network transfers and write permissions start off. Every plan adjustment has a preview, explicit scope and a way back.
6. **Limit work in progress.** Build one primary outcome at a time. Reserve roughly one quarter of each cycle for reliability, accessibility and simplification. After each public checkpoint, review feedback before starting the next group. Defer a feature that cannot name a repeated user problem and a way to measure improvement.

### Launch sequence

| Version | Outcome | GitHub |
|---|---|---|
| 0.33.1 | Current app, subject to the launch checks and patch rule above. | Pre-release |
| 1.0.0-rc.1 | **Test the release as an upgrade.** Freeze features. Test signing continuity, backup restoration, interrupted workouts and old data on physical Android and installed web builds. Repeat candidates only for fixes. | Candidate |
| 1.0.0 | **Stable training core.** Ship the verified experience with installation, upgrade, recovery and known-limitations notes. No new features between the accepted candidate and stable beyond release metadata. | Stable |

### Phase A · Make the current app easier to enter

| Version | User outcome and acceptance test | GitHub |
|---|---|---|
| 0.37.0 / 0.37.1 | **Choose how much to see and log comfortably.** Strategy and everyday-training refinement: optional Strength / Hybrid / Running / Custom experiences over existing modules, cards, shortcuts and Progress sections; Standard / Focus / Compact workout presentations sharing one session; equipment-aware weight choices, fast direct entry and completed-set corrections. Existing users keep their layout, records and history; switching back restores Custom. The 0.37.1 hotfix keeps routine header controls inside the card at narrow widths and 200% text. | **Published 23 Dec 2026** (v0.37.0 and v0.37.1 hotfix) |
| 0.38.0 | **Adapt your training when life gets in the way.** Adaptive scheduling and missed-session previews with Undo; multiple training environments per gym with completed-set context and no GPS; ranked exercise substitutions with honest starting-load guidance; fit-to-time adaptation with before/after previews and adapted-session records; optional keep-useful-changes scopes; deterministic offline quick builder; optional return-after-a-break guidance. Local-first deterministic heuristics — no medical or validated individual-prescription claims. | **Published 24 Dec 2026** (v0.38.0) |
| 0.39.0 | **Make every day's coaching truthful and the workspace calmer.** Phase 4B effective-day/shared disposition correctness (honest baseline, deload, rest/skip/move, override, adapted/return and weekly-review adherence; no persisted fields) + Studio 2.0 semantic design system, SVG icons, responsive phone/tablet/desktop shell, Settings rail, master-detail History/Library, active-workout cockpit and accessible 200% text/320px reflow. | **Published 24 Dec 2026** (v0.39.0) |
| 0.40.0 | **A calmer, personal Studio 3.0.** Refactored B.1 presentation layer across live destinations; Appearance & Personalisation with Light/Dark/true-black AMOLED, surface styles, twelve accents plus custom colour, live preview and restore; nine original device-local Android launcher icons with verified switching/rollback and preview-only web/PWA; optional seasonal themes; protected readiness, pinned weekly calendar and one canonical Home customisation source; Program/Programs wording; active-workout autosave and exactly-once logging reliability. Schema v23, no destructive migration. | **Published 25 Dec 2026** (v0.40.0) |
| 0.37.1 (planned) | **Bring your history.** Improve Hevy, Strong and OpenGym fidelity, add FitNotes and JEFIT, preserve supersets and resolve ambiguous exercises. Preview, undo and re-import without duplicates. Test an upgrade with existing history. | Pre-release |
| 0.37.2 (planned) | **Paste a workout.** Parse common shorthand, aliases, kg/lb, RIR/RPE, bodyweight and circuits locally. Preview unresolved rows. Start, backfill or save as a routine. No silent guesses. | Pre-release |
| 0.37.3 (planned) | **Rest and finish reliably.** Add per-exercise timers, transition rests, overtime, sound and vibration controls. Keep a single timer by default. Offer to trim an unusually long idle tail. Verify screen-off, pause and resume on Android. | Pre-release |

**Review at 0.37.3 (planned pre-1.0 row)** · Ask a new lifter to import or paste one session and log the next without help. Ask an existing lifter to complete the same workout as on 0.36.1. Fix extra steps or confusing prompts before adding planning controls.

### Phase B · Make a plan survive real life

| Version | User outcome and acceptance test | GitHub |
|---|---|---|
| 1.6.0 | **Train in different gyms.** Extend existing profiles with machine identity, settings, photos and load increments. Save ranked backups per slot. Swapping mid-session keeps earlier work and uses the replacement’s own history. | Stable |
| 1.7.0 | **Miss a day without losing the plan.** Calendar, rotating and hybrid schedules use weekly availability. A missed lift rolls forward while a fixed run or race stays put. Explain conflicts and support undo. | Stable |
| 1.8.0 | **Keep useful changes.** Compare planned and completed sessions. Apply selected substitutions, order or set changes to today, the routine or future weeks. Never copy a one-off suggested weight into the base plan by accident. | Stable |
| 1.9.0 | **Finish in the time available.** Shorten the remaining session using priorities, rest, equipment and time left. Preserve completed sets. Show what would be dropped and flag impossible time limits. | Stable |
| 1.10.0 | **Build today’s session.** Use the same time and equipment rules for a fresh session. Respect exclusions, recent work and upcoming commitments. Preview the draft offline and regenerate without creating duplicate workouts. | Stable |
| 1.11.0 | **Return after a break.** Extend current inactivity handling with optional changes to sets and effort as well as load. Distinguish a layoff from a new exercise. Keep a clear route back to the original plan. | Stable |

**Review at 1.11.0** · Test a four-day plan squeezed into three days, a home-to-commercial gym switch, a fixed weekend event and a shortened workout. All four must work without rewriting completed history.

### Phase C · Make progression understandable

| Version | User outcome and acceptance test | GitHub |
|---|---|---|
| 1.12.0 | **Prescribe the actual sets.** Support top and back-off sets, pyramid, rest-pause, cluster, myo-reps, drop percentages, tempo, holds, failure choices and individual rests. Keep ordinary straight sets unchanged. Verify volume and repeated lift blocks. | Stable |
| 1.13.0 | **Choose how a lift progresses.** Extend current rules with triple progression, training max, percentages, 5/3/1, Greyskull, accumulation/intensification, time and manual options. Show the next target and why. Replay missed sessions, deloads and equipment rounding. | Stable |
| 1.14.0 | **Track a goal you care about.** Extend lift targets to reps at load, distance, time and consistency. Add remembered chart choices, ranges, estimated 1RM spread and muscle views for volume, frequency, recent and neglected work. Distinguish recovery estimates from observations. | Stable |
| 1.15.0 | **Get one useful recommendation.** Combine existing recovery, workload, goals and schedule evidence into one optional adjustment. Show supporting evidence and uncertainty. With insufficient evidence keep the plan unchanged. | Stable |
| 1.16.0 | **Decide what to do next block.** Compare adherence, substitutions, duration, strength, endurance and workload against the plan. Offer repeat, revise or finish. Include printable sheets, PDF program export and a plain-text summary. | Stable |
| 1.17.0 | **Find and organise training quickly.** Improve synonyms, custom categories, keyboard use and desktop planning. Run full regression, offline, accessibility and upgrade checks. Remove duplicated controls before freezing scope. | Stable |

**Review at 1.17.0** · Verify that a new lifter can still use basic straight sets without encountering the advanced progression editor. Defer any rule that cannot explain its next target.

### Phase D · Extend hybrid training and Android

All entries below are proposed stable GitHub Releases. Review the next three after each checkpoint. Later numbers express order and can move with evidence. The named capabilities remain in scope.

| Version | Outcome and boundary |
|---|---|
| 1.18.0 | **Bring endurance history.** Batch FIT, GPX, TCX, Strava and Apple Health archive previews with duplicate detection. Extend indoor prescriptions with incline, speed, resistance and effort. |
| 1.19.0 | **Understand effort.** Add steady-effort heart-rate drift and pace efficiency, set and rest overlays where timestamps permit. Suppress unsupported measures and explain missing evidence. |
| 1.20.0 | **Connect Android data.** Optional Health Connect reads and writes by type. Reconcile Garmin, manual and imported records. A full round trip must count each activity once. |
| 1.21.0 | **Prepare for an event.** Add race or sport dates, priority, calendar conflicts, optional taper proposals and a post-event review. Preserve fixed commitments during rotation. |
| 1.22.0 | **Learn from your own history.** Compare similar sessions by rest, sleep, gym or prior cardio. Show sample sizes, confounders and uncertainty. Hide weak comparisons. |
| 1.23.0 | **Train with the phone locked.** Extend active workout notifications with deliberate set and rest actions. Add optional biometric access and private previews. A locked app must respect its user’s chosen restrictions. |

### Phase E · Optional nutrition and media

| Version | Outcome and boundary |
|---|---|
| 1.24.0 | **Log food simply.** Optional diary, meals, calories, macros, personal targets, manual foods, recent items and cached food search. Include export and restore from day one. The lifting-only layout stays unchanged. |
| 1.25.0 | **Make repeat meals fast.** On-demand barcode scanning, corrections, saved meals, recipes, portions, copy yesterday and optional hydration. Unknown barcodes have a manual fallback. |
| 1.26.0 | **See nutrition in context.** Show intake, bodyweight, fasting and training trends together. Separate missing days from zero intake and avoid automatic exercise calorie credits. |
| 1.27.0 | **Protect personal media.** Extend existing encrypted backup and restore to optional media with size previews, integrity checks and recovery after interruption. Verify an existing photo collection before accepting video. |
| 1.28.0 | **Review technique.** Attach private exercise references or set clips, add timestamped notes and compare two lifts at variable speeds. Provide storage controls. Sharing excludes clips by default. |
| 1.29.0 | **Learn the movement.** Start with reviewed, original or appropriately licensed demonstrations for frequently used exercises. Download on demand. Extend coverage only after quality and size checks. |

### Phase F · Optional tools, distribution and connected devices

| Version | Outcome and boundary |
|---|---|
| 1.30.0 | **Speak a workout.** Route supported on-device dictation through the text preview. Show recognition uncertainty, ask before saving and retain keyboard fallback. |
| 1.31.0 | **Arrive ready to train.** Optional local membership cards, gym selection and arrival prompts. Manual selection remains available. Limit reminders and keep location access optional. |
| 1.32.0 | **Choose motivation.** Private milestones and optional challenges respect rest days and planned breaks. No public ranking or mandatory streaks. |
| 1.33.0 | **Train in another language.** Ship a complete first additional locale, exercise aliases and local dates, decimal formats and units. Prepare string extraction and layout tests during earlier releases. |
| 1.34.0 | **Distribute a fully open Android build.** Verify dependencies, reproducibility, identity and upgrade guidance. Submit for F-Droid inclusion if eligible. Directory acceptance is external. |
| 1.35.0 | **Sync with your own server.** Optional self-hosted service with local queues, device enrolment, conflict resolution and recovery. Test simultaneous edits, offline deletion and duplicate imports before enabling writes. Keep independent backups. |
| 1.36.0 | **Hand off an active session.** Transfer editing between desktop and phone explicitly. A stale device cannot finish the same workout twice. |
| 1.37.0 | **Log from Wear OS.** Cached sessions, set completion, corrections, rest alerts and offline reconciliation. Phone-only and server-free operation remain supported. |
| 1.38.0 | **Ask an optional assistant.** Keep file exchange. Add opt-in provider connections with a visible data preview, read-only analysis first and approval for proposed changes. Offline progression remains independent. |
| 1.39.0 | **Connect personal tools.** Permission-scoped local MCP access and opt-in signed webhooks. Preview and revoke access. Test retries without duplicate writes. |
| 1.40.0 | **Work with a coach.** Share selected plans, feedback and clips by consent. Approve prescriptions before use. Explain revocation and what a recipient may already have downloaded. |
| 1.41.0 | **Bring the core to iOS.** Require offline logging, backup portability, accessibility and physical-device reliability. Document platform gaps and distribute through an appropriate Apple channel alongside GitHub notes. |
| 1.42.0 | **Continue on Apple Watch.** Reuse workout ownership and reconciliation rules. Test disconnected logging, corrections and reconnects on real hardware. |

### How to decide whether to proceed

- **Before the launch pre-release**, capture 0.33.1 tap counts, cold start, offline load, initial download size and screenshots at 320, 390 and 412 px plus desktop. Record the same flows with enlarged text. Use test fixtures and voluntary feedback without adding telemetry.
- **For every release**, run the existing verification suite and relevant browser and Android checks. Compare default screens and core tasks with baseline. Investigate any extra tap, new permission prompt or measurable slowdown. Fix regressions or document an explicit trade-off before shipping.
- **At each GitHub checkpoint**, test clean install and upgrade from the previous public build with real signing identity, plus migration fixtures from 0.33.1. Exercise interrupted logging, backup and restore, historical PRs, exports and disabled modules. No unresolved data loss, duplicate activity, broken upgrade or blocked primary task.
- **At the 1.0 candidate**, run at least one complete training week on physical Android and installed web builds. Include a planned lift, unscheduled session, GPS run, offline interruption, missed day, edit and restore. A material fix restarts the affected tests.
- **For each public build**, use approved annotated tags on verified main, increasing Android version codes, signed and verified APK, SHA-256 checksums, build identity, concise cumulative notes, limitations and upgrade instructions. Verify compiled Garmin capability before labelling an APK. Retain the AAB for distribution workflows. Keep the previous working build accessible and document safe recovery if a schema changed.
- **Every three stable releases**, ask what can be removed, merged or hidden. Assess the next three against feedback, maintenance cost, device coverage and evidence. A repeated core failure takes priority over the next feature. Update version assignments openly when scope moves.

### Decisions still required before implementation

The product policy currently parks some work. Reopen running expansion, movement media, Android surface changes, new connectors, server sync, AI and new platforms individually before their respective milestones. Decide data ownership, ongoing support, distribution and privacy implications with each proposal. Do not make optional integrations dependencies of existing features.
