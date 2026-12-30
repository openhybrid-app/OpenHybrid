<p align="center">
  <img src="icon-512.png" width="112" alt="OpenHybrid app icon">
</p>

<h1 align="center">OpenHybrid</h1>

<p align="center">
  <strong>Strength. Endurance. Conditioning. Recovery. Analytics.</strong><br>
  One integrated, local-first athlete platform for strength, endurance, conditioning, motorsport, recovery and analytics — now with the personalised Athlete Dashboard, nine-area Analytics, actual strength goals and consent-gated interactive maps.
</p>

<p align="center">
  <a href="https://img.shields.io/badge/license-AGPL--3.0--only-0b7a68?style=flat-square"><img src="https://img.shields.io/badge/license-AGPL--3.0--only-0b7a68?style=flat-square" alt="License: AGPL-3.0-only"></a>
  <a href="https://img.shields.io/github/package-json/v/openhybrid-app/OpenHybrid?label=version&amp;style=flat-square"><img src="https://img.shields.io/github/package-json/v/openhybrid-app/OpenHybrid?label=version&amp;style=flat-square" alt="Current version"></a>
  <a href="https://img.shields.io/badge/platform-PWA%20%2B%20Android%208%2B-2f6f66?style=flat-square"><img src="https://img.shields.io/badge/platform-PWA%20%2B%20Android%208%2B-2f6f66?style=flat-square" alt="Platform: PWA and Android 8+"></a>
  <a href="https://img.shields.io/badge/status-pre--1.0%20active%20development-c7772d?style=flat-square"><img src="https://img.shields.io/badge/status-pre--1.0%20active%20development-c7772d?style=flat-square" alt="Status: pre-1.0 active development"></a>
  <a href="https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.42.0"><img src="https://img.shields.io/badge/Android-public%20beta%200.42.0-0b7a68?style=flat-square" alt="Android public beta 0.42.0"></a>
</p>

<p align="center">
  <a href="https://openhybrid.app/demo"><strong>Try Demo →</strong></a>
  &nbsp;·&nbsp; <a href="https://openhybrid.app/"><strong>Open Web App →</strong></a>
  &nbsp;·&nbsp; <a href="https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.42.0"><strong>Download Android Beta →</strong></a>
  &nbsp;·&nbsp; <a href="#install-and-get-started">Install</a>
  &nbsp;·&nbsp; <a href="#athlete-dashboard-0420">Athlete Dashboard</a>
  &nbsp;·&nbsp; <a href="#availability-and-roadmap">Availability</a>
  &nbsp;·&nbsp; <a href="#privacy-and-data-ownership">Privacy</a>
  &nbsp;·&nbsp; <a href="#technical-documentation">Docs</a>
</p>

> **Free, open source and private by design.** No account, no subscription, no advertising SDK and no OpenHybrid cloud. Your training history lives on your device in an installable offline web app, with a signed **Android public beta** APK available from [GitHub Releases](https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.42.0) and full source in this repository. Licensed **AGPL-3.0-only**.
>
> **Want to look around first?** [Try the interactive demo at openhybrid.app/demo](https://openhybrid.app/demo) — a fictional athlete with sample workouts, programs, runs, recovery, conditioning and analytics, isolated from your real data and now opening directly into the New Athlete Dashboard. No account is needed and nothing in the demo touches an existing profile.

<table>
  <tr>
    <td width="33%" align="center">
      <img src="docs/release-0.42.0/gallery/today-390-dark.png" width="100%" alt="OpenHybrid 0.42.0 Athlete Dashboard Today on mobile in Studio dark showing today's workout, Training Brief, readiness, last seven completed days and indicators">
      <br><sub><strong>Your training day, first.</strong> One real Today decision built from your own training, recovery and goals.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/release-0.42.0/gallery/analytics-strength-390.png" width="100%" alt="OpenHybrid 0.42.0 Strength Analytics on mobile showing observed 5-rep performance, actual goal, comparison chart and muscle map access">
      <br><sub><strong>Performance you can trust.</strong> Actual observed working sets lead; estimated 1RM stays a separate estimate.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/release-0.42.0/gallery/history-390.png" width="100%" alt="OpenHybrid 0.42.0 History overlay showing exact pair-record training, filters and search">
      <br><sub><strong>One exact record.</strong> Five-item navigation reaches History, Analytics, Plans, Train and Home without hiding your record.</sub>
    </td>
  </tr>
</table>

<sub>All screenshots are genuine captures of the released production app with one coherent, entirely fictional athlete and synthetic data (0.42.0 live production captures 30 December 2026; earlier 0.41.1 logger/map, 0.41.0 Advanced Programming and Studio 3.0 captures remain in the gallery). The public web demo is browser-only; native GPS, Health Connect and closed-app notifications remain Android-app features. [Open the full gallery](docs/screenshots/readme/README.md) and the [0.42.0 live production gallery](docs/release-0.42.0/gallery/index.html).</sub>

## Why OpenHybrid?

Most training apps force a choice: a strength logger with running bolted on, or a running app that barely understands the gym. OpenHybrid is an **integrated, local-first athlete platform** that treats strength, endurance, conditioning, motorsport, recovery and analytics as one training picture — and keeps the whole record on your device.

- **Athlete Dashboard (0.42.0).** A personalised Today decision with Training Brief and Why, readiness against your own baseline, seven-day activity strip, configurable indicators and cards, nine-area Analytics, actual vs estimated strength goals, interactive muscle exposure analysis and reversible Classic mode. See [Athlete Dashboard](#athlete-dashboard-0420).
- **Serious strength logging.** Fast set-by-set entry with previous values, suggested next loads, RIR/RPE, rest timers, supersets, warm-ups, bodyweight and assisted work, plate maths and equipment profiles. Structured volume is counted once, saved conventions stay readable, and live cards show working volume and progress. Stage several exercises in the multi-select picker and add them in one save; tap the Volume total for a per-exercise breakdown that jumps back to each card.
- **Maps only when you allow them.** Recorded routes start as an offline Route only outline with zero third-party requests. Interactive maps load OpenStreetMap tiles only after explicit, device-local consent that you can revoke at any time. When enabled, map views offer pace/heart-rate/elevation/speed overlays with legends, start/finish markers, direction cues, lap highlighting, full-screen/reset controls and chart-selection sync.
- **Your training, your view.** Strength, Hybrid, Running and Custom experiences, plus Standard, Focus and Compact workout views over the same live session. Presets stay independent of connected health, and switching views never resets entries or rest.
- **Weights you can actually load.** Equipment-aware suggestions for configured bars, plates, dumbbells, machine stacks, bands and independent left/right sides, with direct numeric entry and immediate corrections.
- **Running that belongs in the same app.** Native Android GPS recording with a live map, pause/resume, splits, route history, best efforts, race-time estimates and detailed FIT activity import.
- **Structured set plans when you need them.** Straight sets stay the default. Progressive-disclosure **Set plan** adds per-set targets, roles, rest, tempo, effort and notes, drop chains, rest-pause, myo-reps, clusters, AMRAP/failure, timed holds, loaded carries, bodyweight/assisted work and repeated exercise blocks. Legacy plans stay readable and convert only on an explicit edit.
- **Progression that explains itself.** One deterministic recommendation owner covers Double, Linear, Rep/Rep-first, Autoregulated RIR/RPE, percentage/training-max, top-set + back-off, volume, time, distance, bodyweight, weighted calisthenics and assisted methods, with dated training maxes, configurable deloads, equipment-aware rounding, honest recovery/return/stall guards and a transparent **Why this target** explanation. Override one session when you want, without rewriting history. No black-box AI.
- **The whole hybrid picture.** Unified training load and recovery intelligence from your own personal baselines: strength work, cardio and conditioning, external sport, sleep, resting heart rate, HRV and daily check-ins.
- **Plans, library and analytics in one place.** 58 built-in programs, a plan studio, a 5,718-entry exercise library, muscle heatmaps, records, body composition and custom reporting ranges.
- **Adaptive when life gets in the way.** Plan around missed sessions, train across multiple gyms, shorten a workout to the time available, choose honest exercise alternatives, keep useful changes, build a quick session and return after a break — local deterministic guidance, no black-box AI.
- **Studio 3.0, one responsive system.** A calmer, typography-led workspace with Light, Dark and AMOLED modes, twelve curated accents plus custom colour, one inline SVG icon family, teal primary actions, flat surfaces and proper phone, tablet, laptop and ultrawide layouts — including persistent desktop navigation, Settings category rail, and History/Exercise Library master-detail.
- **Personalisation that stays yours.** Appearance & Personalisation includes live preview, light/dark/AMOLED, surface style, 12 accents + custom colour, nine Android launcher icons (preview-only on web), optional seasonal themes and unified Home customisation with honest readiness presentation and a pinned weekly calendar.
- **Daily coaching that stays honest.** One read-only effective-day resolver and shared decision now feed Home, Today, coaching, reminders, Train/cockpit and Weekly Review, so deload weeks, rest days, skipped or moved sessions and adapted/return workouts never produce contradictory push, PR or missed-workout advice.
- **Yours to keep.** Works offline, needs no account, carries no ads or telemetry, and moves with validated JSON/CSV/FIT portability plus optional encrypted backups. Schema v24 is an additive migration: existing history, plans, routines, backups and training data are preserved; malformed imports are repaired or refused with a report.

<p align="center"><a href="https://openhybrid.app/"><strong>Try OpenHybrid in your browser →</strong></a></p>

## Athlete Dashboard (0.42.0)

OpenHybrid 0.42.0 adds the production **Athlete Dashboard**, built on the same canonical training, activity, load and recovery owners as the rest of the app. It is not a second app or a separate data store: your history, goals, preferences and backups remain shared and schema **v24** stays unchanged.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/release-0.42.0/gallery/today-1440-dark.png" width="100%" alt="OpenHybrid 0.42.0 desktop Athlete Dashboard Today with persistent sidebar, hero, Training Brief, readiness, weekly strip and indicators">
      <br><sub><strong>Today on desktop.</strong> Persistent sidebar, compact hero, Brief, readiness, last seven days and indicators.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/release-0.42.0/gallery/analytics-overview-1440.png" width="100%" alt="OpenHybrid 0.42.0 Analytics Overview on desktop with nine category tabs, range selector, comparison chart and supporting metrics">
      <br><sub><strong>Nine-area Analytics.</strong> Overview, Strength, Load, F45 &amp; Conditioning, Running, Recovery, Body, Motorsport and Consistency.</sub>
    </td>
  </tr>
</table>

- **Today, at a glance.** One real Training Brief decision — what to train, the prescription and comparable previous performance — with a **Why** explanation. Readiness compares today's sleep, HRV and resting heart rate with your own 28-day baseline, showing freshness, confidence and honest missing/stale states.
- **The week in context.** The seven-day strip shows completed, planned, missed, active and rest days with modality icons, total duration, state labels and multi-session counts; opening a day shows its recorded and planned sessions and jumps to exact History entries.
- **Make it yours.** Choose performance indicators (load, a lift, actual or estimated goal, running, conditioning, cycling, bodyweight, recovery, consistency or motorsport), hide or reorder Today cards, pick Performance/Athletic/Overview styles and artwork, choose navigation (five items `Home · Train · History · Analytics · Plans` or four tabs plus History), and link Studio 3.0 theme and accent preferences.
- **Analytics that explain.** Every area supports range presets 7D/30D/3M/1Y/All and 4/8/12/26/52 completed weeks, custom dates, previous/next/latest, selectable series, interactive points, aligned previous-period comparison, exact dates, absolute and optional percentage change, accessible tables, method notes, point drilldown and focus/Back restoration. Charts measure their stage so labels stay readable; mobile and tablet use an accessible 3×3 category grid, desktop a nine-column row.
- **Strength goals that stay honest.** Actual rep goals such as **Bench 120 kg × 5** are satisfied only by qualifying observed working sets in the comparable exercise setup; estimated 1RM is shown separately and never substitutes for observed work. **Squat 140 kg × 5** shows its qualifying observed set; **105 kg × 5** with a **122.5 kg** estimate honestly stays *Not achieved* for 120 × 5. Legacy numeric `prGoals` stays read-only estimated 1RM.
- **Muscle exposure and training load.** Interactive front/back muscle map with direct/indirect working-set credits, contributing exercises and an accessible table; ATL/CTL/TSB load history, comparisons, conditioning/F45 time and high-intensity exposure, Running with cadence and best efforts, Recovery, Body, Motorsport and Consistency each use their own units and definitions. Unknown effort remains unknown; motorised distance never inflates human-powered running or cycling.
- **History and navigation.** The five-item experience adds History as a first-class destination while opening the existing exact-record History overlay/calendar; Progress IDs, deep links, notifications, active-workout resume and Android Back remain preserved. Active-workout notification return opens the same session without duplicating sets or history.
- **Classic mode and upgrade behaviour.** Fresh installs default to the New dashboard with no introduction. Existing installations stay on **Classic** until you choose; a clear, dismissible one-time introduction explains that switching is immediate and reversible in **Settings → Appearance & Personalisation → Dashboard experience** (or **Personalise → Switch back to classic dashboard**), nothing is deleted, and active workouts/recordings are never interrupted. Explicit choices always win and `/demo` opens the New dashboard directly.
- **Persistence and privacy.** Additive `state.strengthGoals` and device-local `settings.ui.dashboard` remain schema v24. Malformed, invalid or mixed goal/layout data fails closed with accurate reasons; explicit empty-goal replacement requires confirmation; save/quota failures roll back atomically. Legacy `prGoals`, history, plans, recordings, map consent, drafts and unrelated settings are preserved. General backups exclude device-local layout and map consent; portable goals/layout export/restore is explicit with opt-in layout restore. Strict strength-goal primitive validation (R16–R18) rejects coerced booleans/arrays/objects/malformed strings across replace, merge, portable transfer, snapshots, Android mirror/bridge, split storage and rollback.
- **Privacy and offline.** No account, backend, telemetry, remote font or remote media; the app works offline and uses a strict Content-Security-Policy with zero third-party requests before explicit map-tile consent.

<p align="center"><a href="https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.42.0"><strong>Read the 0.42.0 release notes and visual gallery →</strong></a></p>

## Strength training

A strength session should feel like a focused cockpit, not a form. OpenHybrid keeps the current exercise and next set in front of you and puts everything else one gesture away.

- **Fast, honest set logging.** Weight, reps, time or distance; per-side and unilateral work; bodyweight, added-resistance, assisted and banded sets; holds and carries.
- **Set types and effort.** Warm-up, drop and AMRAP sets, failure flags, inline RIR or RPE, and an optional rest-dock rating that asks how many reps you left in reserve.
- **Rest that stays out of the way.** An opaque rest dock with Pause, ±15 seconds, Skip and the next set clearly visible above it. On Android, a closed-app/screen-off rest alert can fire when the rest ends.
- **Previous performance and suggestions.** Last time's sets sit beside each row; when the evidence supports it, OpenHybrid suggests the next working weight or reps and explains why.
- **Supersets and circuits.** Group exercises, rest after the last member, and keep an accurate record of every member's sets.
- **Equipment-aware.** Configurable equipment profiles, owned plate pairs, dumbbell and machine ladders, a plate solver and per-exercise setup profiles keep suggestions to weights you can actually build.
- **Swap or add an alternative.** Ranked, explainable substitutes keep completed work intact; adding an alternative for the remaining sets never rewrites what you already logged.
- **Exercise notes, session notes and review.** Save a session receipt, edit a completed workout in History, repeat it later, or share a designed summary image.
- **Workout sharing.** Share Studio turns a saved workout into a PNG or multi-page ZIP in Summary, Photo, Strength, Minimal, Sticker or Detailed templates — portrait, square or story, light, dark, accent or custom colours, with privacy-safe defaults.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/readme/workout-rest-light.png" width="100%" alt="Active workout in Light theme with a 3 minute rest timer and the next Deadlift set visible above the dock">
      <br><sub><strong>Rest without losing the next set.</strong> Previous values, plate hint and rest controls together.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/readme/share-studio-dark.png" width="100%" alt="Share Studio in dark theme previewing a Strength template with volume, sets, time and muscle map">
      <br><sub><strong>Share Studio.</strong> Real session data, your template and colours, exported on device.</sub>
    </td>
  </tr>
</table>

## Experiences and workout views

Choose how much you want to see without losing the record underneath. Experiences adjust training layout only; connected Health and Garmin preferences, credentials and history stay exactly as you configured them.

- **Strength, Hybrid, Running and Custom experiences.** Pick a specialised training focus from Settings → Training → Modules or derive one from your onboarding focus. Strength foregrounds lifting, recovery and progression; Hybrid keeps strength and endurance together; Running leads with endurance and recovery. Your own setup is snapshotted as Custom, refreshes when you change modules or cards, and restores with the distinct **Restore previous layout** action. Existing profiles are never forced onto a preset.
- **Independent health preferences and background controls.** Connected Health, Garmin and Health Connect settings are separate from training presets. Turning Health off also gates native Android background sync work and queued Garmin/Health Connect jobs; re-enabling resumes scheduling without changing credentials, permissions, history or audit state.
- **Standard, Focus and Compact workout views.** Switch at any time, including mid-workout. Focus leaves only the current exercise with the next set highlighted, previous performance above the rows and the rest dock visible. Compact tightens headers, chrome and rows while keeping inputs, completion, previous values and the rest dock. Typed entries, completed sets, paused rest, scroll position and calculations stay intact across views.
- **Equipment-aware weight selection.** Set options suggests achievable weights from your active equipment profile: configured bars and plates (including EZ bars), dumbbells, enabled cable/machine stacks, bands converted to your display units, and separate Left/Right suggestions for independent-side work. kg/lb display, bodyweight and assisted rows are supported; manual entry always remains available.
- **Direct entry and honest corrections.** Type straight into focused weight or rep fields and move through weight → rep → next set with Enter. Correct a completed set without duplicating rows; totals, completed-set counts and personal records update immediately. Independent-side drafts survive reload and reconciliation, and an interrupted session keeps its draft.
- **Backup and restore continuity.** `.ohb`/JSON restore preserves your experience preset, saved Custom layout, workout view and independent health preferences alongside existing program, history, equipment and body measurements.

<table>
  <tr>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/workout-dark.png" width="100%" alt="Demo active strength workout in Standard view, Studio dark, showing Incline Dumbbell Press with previous performance, set rows and the live rest dock">
      <br><sub><strong>Standard.</strong> Every control and secondary detail on the one live session.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/workout-focus-dark.png" width="100%" alt="Demo active strength workout in Focus view, Studio dark, showing Back Squat with previous performance above highlighted rows and the rest dock">
      <br><sub><strong>Focus.</strong> Current exercise, next set, previous performance and rest only.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/workout-compact-dark.png" width="100%" alt="Demo active strength workout in Compact view, Studio dark, showing denser Back Squat rows, all three sets, add-set controls and the rest dock">
      <br><sub><strong>Compact.</strong> Denser rows and folded secondary detail, same entries and calculations.</sub>
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/readme/studio-settings-desktop.png" width="100%" alt="Studio 3.0 Settings in Studio dark showing the persistent desktop category rail, profile summary and grouped settings navigation">
      <br><sub><strong>Settings and experiences.</strong> One responsive Settings workspace with a persistent category rail on larger screens.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/readme/studio-active-desktop.png" width="100%" alt="Studio 3.0 desktop active workout showing the exercise navigation rail, focused logging card and session controls">
      <br><sub><strong>Desktop cockpit.</strong> Exercise rail, central set logging and Session Overview share one responsive workspace; suggestions still come from the active equipment and manual entry remains available.</sub>
    </td>
  </tr>
</table>

## Studio 3.0 — one calmer, responsive workspace

Studio 3.0 is a single presentation layer built on semantic tokens, existing components and one inline SVG icon family. It adds no second app, framework, backend, font, remote resource or stored field. Light, Dark and true-black AMOLED share the same warm-paper/charcoal hierarchy, flat surfaces and teal primary action; phone bottom navigation becomes a tablet rail and then a persistent desktop sidebar with primary destinations, Settings/Help and a collapsible state.

<table>
  <tr>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/studio-home-desktop.png" width="100%" alt="Studio 3.0 Home at 1440px desktop width in Studio dark showing persistent sidebar, protected readiness, today card, week ahead and dashboard modules">
      <br><sub><strong>Desktop Home.</strong> Persistent sidebar, bounded editorial dashboard and calm hierarchy.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/studio-history-desktop.png" width="100%" alt="Studio 3.0 History at desktop width showing the persistent activity list beside the open strength workout detail">
      <br><sub><strong>History master-detail.</strong> The list stays beside the open record on wide screens and collapses to list → detail on phones.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/studio-library-desktop.png" width="100%" alt="Studio 3.0 Exercise Library at desktop width in Studio dark showing the searchable exercise list and summary rows">
      <br><sub><strong>Library master-detail.</strong> Search results remain visible while the detail and technique guide stay in context.</sub>
    </td>
  </tr>
</table>

- **Everyday screens refined.** Home, Train landing, active cockpit and finish review, Progress analytics/recovery/running, Plans home/detail/calendar/editor, History, Exercise Library, Settings, onboarding, mandatory sex gate, fasting, demo and Share Studio use one token, typography, spacing, control, sheet and empty-state layer.
- **Accessible by default.** Targets stay at least 44×44 with 48px preferred primary actions, visible keyboard focus, Escape/Back paths, state text alongside colour, reduced-motion support and 320px–3440px reflow at 200% text with no page-level horizontal overflow. The anatomy SVG graphic is documented separately because individual muscle-shape hit zones are smaller, alongside the adjacent ≥44px muscle buttons.
- **Nothing resets on resize.** Active workout inputs, exercise rail, session status, History/library selection and open sheets survive orientation, desktop resize and zoom; responsive adaptation is CSS/DOM-only and writes no storage.

## Appearance & Personalisation

Studio 3.0 adds a dedicated Appearance & Personalisation area in Settings. A live preview updates as you choose an appearance mode, surface style and accent colour; all preferences stay device-local, work offline and adapt automatically for readable contrast.

<table>
  <tr>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/appearance-dark.png" width="100%" alt="Studio 3.0 Appearance and Personalisation in dark mode showing live preview, appearance modes, surface style and accent swatches">
      <br><sub><strong>Appearance &amp; Personalisation.</strong> Live preview, Light/Dark/AMOLED, surface style, 12 accents and custom colour.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/customise-home-dark.png" width="100%" alt="Studio 3.0 Customise Home showing protected readiness notice, readiness display, performance metrics and grouped Home sections">
      <br><sub><strong>Customise Home.</strong> Protected readiness, metrics and a pinned weekly calendar with one shared layout source.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/app-icons-dark.png" width="100%" alt="Studio 3.0 App icon page showing the nine original OpenHybrid icons with preview-only notice on the web">
      <br><sub><strong>Nine original app icons.</strong> Preview-only on web/PWA; device-local switching on Android.</sub>
    </td>
  </tr>
  <tr>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/seasonal-themes-dark.png" width="100%" alt="Studio 3.0 Seasonal themes page showing optional seasonal cards and restrained decoration controls">
      <br><sub><strong>Seasonal themes.</strong> Off by default; optional accents and subtle decoration.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/appearance-light.png" width="100%" alt="Studio 3.0 Appearance and Personalisation in light mode showing the warm paper workspace">
      <br><sub><strong>Light, Dark and AMOLED.</strong> One semantic token system with readable contrast in every mode.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/onboarding-dark.png" width="100%" alt="OpenHybrid onboarding welcome in Studio 3.0 showing get started, demo and restore from backup">
      <br><sub><strong>Welcome and restore.</strong> Local-first onboarding with backup restore and isolated demo.</sub>
    </td>
  </tr>
</table>

- **One visual system across modes.** Follow system, Light, Dark and true-black AMOLED; neutral or subtly tinted surfaces; twelve named accents plus a custom colour picker with HEX validation, recent colours, apply/cancel and reset.
- **Home, readiness and the weekly calendar.** Daily readiness sits above Today with explicit no-data/limited-signal states; the weekly calendar is pinned directly under Today; grouped Studio 3.0 controls and Customise Home edit the same stored order and visibility.
- **Launcher icons and seasonal themes.** Nine original launcher icons on Android with atomic switching where supported, verification and rollback; web preview only. Optional seasonal themes are off by default, never change the launcher icon and hide during active workouts unless you opt in.
- **Workout reliability.** Debounced autosave flushes on backgrounding/close, cancels on discard/finish and never writes into another session; rapid manual/one-tap/RIR completion is exactly-once.

## Daily coaching correctness

The training brain keeps one answer for the real calendar day. A pure read-only EffectiveDay resolver and shared DayDisposition feed Home, the Today card, morning briefing, reminders, coach Q&A, Train landing/cockpit, Weekly Review, strength insights and the week strip.

- **Moved, skipped and overridden days stay truthful.** A moved-away or skipped session is a rest day, not a missed workout; moved-in sessions count on their destination date; retained week overrides, rotation and hybrid components remain separate from completed history.
- **Deload is one plan-wide truth.** Planned labels, explicit flags, applied deloads and custom rules agree across progression, diagnostics, adaptive progression, stall lists, insights, Hybrid Score and risk copy. Prescribed deload workouts still train, but progression holds and push/PR language is suppressed.
- **No false baseline conclusions.** Insufficient dated load history is never bypassed by recent RPE entries; readiness-score text describes recovery evidence only instead of commanding a PR or high-intensity session.
- **Adapted and return sessions remain visible.** Fit-to-time and return-after-break context is carried into daily guidance without stacking contradictory reductions or rewriting plans/history; schema v24 adds the training-max store and canonical plan/session structures additively while preserving existing data.

## Adaptive planning and workout flexibility

Life does not follow a fixed weekly template. Phase 3 adds optional, contextual local tools that help you adapt the plan without rewriting your history or losing what you already logged. Every recommendation is deterministic, inspectable and works offline — there is no server-side AI and no medical or scientifically validated individual prescription claim.

- **Adapt your training when life gets in the way.** **Schedule & missed sessions** previews missing or unfinished sessions for the current week. Fixed runs, commitments and rest days stay anchored; choose complete today, move to a free day, shift remaining sessions, skip an occurrence or keep the schedule, with reasons, individual previews and Undo.
- **Train across multiple gyms and equipment environments.** Maintain separate environments in **Gym & equipment**, each with its own equipment, increments, machine/bench/seat setup notes and preferred substitutions. Switch as a **This session** temporary choice or **Make default**. Completed sets record the gym they were logged with so performance stays comparable per environment; no GPS or location permission is used.
- **Fit workouts to the time available.** **Fit to time** previews a shorter remaining session for 15, 20, 30, 45, 60 or custom minutes. It keeps pinned and priority compounds, trims accessory sets or exercises, never increases intensity to compensate, leaves completed sets untouched and refuses impossible windows honestly. Shortened sessions are saved as adapted rather than presented as the full prescription.
- **Find suitable exercise alternatives.** **Swap Exercise** ranks alternatives by pattern, muscles, available equipment, goal, familiarity/history, preferences and exclusions. Cards explain differences and give own-history or conservative starting-weight guidance — your original exercise's load is not automatically transferred. Save preferred alternatives, exclude unsuitable ones and keep completed sets under their original identity.
- **Keep useful changes.** The optional **Keep useful changes** section in finish review lets you carry selected durable edits to today only, this routine, future occurrences or remaining program weeks. Temporary weights, failed reps and recovery adjustments are excluded; completed weeks and history are never rewritten and Undo is available.
- **Build a quick workout.** **Build a workout** generates a deterministic offline draft from available time, focus, intensity, preferred type and exclusions, considering recent training, upcoming program work, favourites and history. Regenerate without writing data, adjust or lock exercises, start one independent session or save it as a routine.
- **Return after a break.** **Return after a break** explains dated on-device inactivity evidence and offers optional adjustments: resume unchanged, reduce weights or sets, choose a lighter return session, repeat the current week or adjust manually. Nothing changes until you choose, and program templates/history stay untouched. This is a training nudge, not medical advice.

<table>
  <tr>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/adaptive-schedule-light.png" width="100%" alt="Schedule and missed sessions sheet in Light theme showing Lower Strength B and Conditioning and Mobility needing attention, preview options and schedule preferences">
      <br><sub><strong>Adaptive scheduling.</strong> Preview a move, shift, skip or keep decision with its reasons and Undo.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/environments-dark.png" width="100%" alt="Gym and equipment sheet in Studio dark showing Demo community gym, Home garage and Hotel gym with This session and Make default actions">
      <br><sub><strong>Training environments.</strong> Separate gyms with their own kit, setup notes and completed-set context.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/fit-time-dark.png" width="100%" alt="Fit to time preview in Studio dark showing before approximately 47 minutes and after approximately 17 minutes with Back Squat, Romanian Deadlift, Walking Lunge and Standing Calf Raise retained and sets reduced">
      <br><sub><strong>Fit to time.</strong> A clear before/after preview that protects priority work and completed sets.</sub>
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/quick-builder-dark.png" width="100%" alt="Quick Builder sheet in Studio dark showing available minutes, focus, intensity, preferred equipment, exclusions and a generated 30 minute Full Body preview with Back Squat">
      <br><sub><strong>Quick builder.</strong> A deterministic offline draft from your time, equipment and recent training.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/swap-substitution-dark.png" width="100%" alt="Swap Exercise sheet in Studio dark showing ranked alternatives Front Squat, Paused Squat and Pin Squat with Close match labels, explanations and honest starting-weight guidance">
      <br><sub><strong>Exercise alternatives.</strong> Ranked explanations and honest load guidance — original loads are never copied.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/return-after-break-dark.png" width="100%" alt="Returning after a break sheet showing dated inactivity evidence, last session context and optional adjustment choices">
      <br><sub><strong>Return after a break.</strong> Optional adjustments from dated on-device history; nothing changes until you choose.</sub>
    </td>
  </tr>
</table>

<sub>Fresh 0.41.0 captures of the current Studio 3.0 and Advanced Programming surfaces. See the <a href="docs/screenshots/readme/README.md">screenshot gallery</a> for Keep useful changes, quick-builder light, narrow 320px/200% text and the complete visual index. The return-after-break capture uses an isolated synthetic inactive-history fixture because the demo athlete is recently active.</sub>

## Running and native GPS

OpenHybrid records runs directly on Android through a native foreground location service — no watch or secondary app required. The same app also tracks manual runs and walks, imports FIT files, and keeps running history beside your lifting.

- **Start a GPS run in OpenHybrid.** Quick Start → Run from Home or Train. On Android, a location foreground service keeps recording while the screen is off or you switch apps, with a visible notification while tracking.
- **Live feedback.** Elapsed and moving time, distance, live and average pace, GPS signal quality, and a live route map. Pause and resume mid-run.
- **Saved route, splits and analysis.** Finish a run to get a saved recap with the route map, pace chart and kilometre splits. Route data stays in local storage; shared images exclude route and exact locations unless you explicitly opt in.
- **Best efforts and race estimates.** Fastest 1 km, 1 mi, 5 km and 10 km windows are calculated from recorded splits, with clearly labelled Riegel race-time estimates and estimated VDOT. A missing distance is shown as not recorded, never invented.
- **Imported activities too.** FIT files from Garmin, Wahoo, Coros, Zwift and other exporters are parsed locally with laps, splits, heart-rate zones, elevation, cadence, power, training effect, workout steps and route outlines where the file provides them.
- **Browser fallback.** The web app can use browser geolocation while it stays in the foreground; background recording, the native journal and reliable screen-off tracking require the Android app.

<table>
  <tr>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/run-recap-dark.png" width="100%" alt="Completed run recap showing distance 3.87 km, pace 5:18 per km, route map and pace-per-km bars">
      <br><sub><strong>Saved run.</strong> Map and pace chart from the recorded GPS session.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/running-best-efforts-light.png" width="100%" alt="Running analytics showing best efforts for 1 km, 1 mile, 5 km and 10 km plus labelled race estimates">
      <br><sub><strong>Best efforts.</strong> Measured windows and clearly labelled race estimates.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/run-splits-dark.png" width="100%" alt="Run breakdown showing kilometre splits, pace and GPS quality audit">
      <br><sub><strong>Run detail.</strong> Kilometre splits, HR and an honest GPS quality audit.</sub>
    </td>
  </tr>
</table>

## Personalised training intelligence

OpenHybrid's coaching engine is deterministic and inspectable. It reads completed, comparable sets from the same exercise, prescription, load basis and setup — then gives one clear suggestion with its reasoning.

- **Progression styles.** Choose Double, Linear, Rep-first or Autoregulated globally, per program or per exercise, with a Strength, Hypertrophy or Endurance rep buffer.
- **RIR/RPE-aware.** Recorded effort can progress, hold or ease a target. Missing or contradictory effort is treated as unknown rather than guessed.
- **Equipment and setup aware.** Owned plate pairs, dumbbell ladders and machine stacks bound load jumps. Per-exercise setups keep separate histories and increments, so a home setup never borrows a commercial-gym load.
- **Plateaus and deloads.** Repeated comparable misses trigger a progress check; planned deloads suppress increases; a lighter week can be previewed with Undo. Nothing changes a stored plan silently.
- **Recovery-informed.** When existing readiness or load signals suggest caution, progression can hold the load; you can switch that influence off in Workout settings.
- **Explained on screen.** The logger, saved recap, Home and Progress all read the same decision and explain the evidence behind it. First-ever lifts are baselines, not personal records.

> **Example.** Bench Press is prescribed 4 × 6. Last session you completed all four sets at 80 kg × 6 with RIR 2. OpenHybrid suggests **82.5 kg × 6** and shows the previous work. If a set had failed or effort was near failure, it would hold 80 kg and ask you to consolidate instead.

## Hybrid training and recovery

Training load is not one number. OpenHybrid keeps resistance work, cardiovascular and conditioning work, high-intensity exposure, external sport, walking and perceived effort as distinct, dated dimensions — then adds the recovery context around them.

- **Unified training load.** Weekly resistance and cardio/conditioning load, duration by modality, muscle exposure, high-intensity evidence, effort coverage and tolerance versus your own recent weeks. Walking stays separate time on feet; motorised sport never inflates running or cycling totals.
- **Recovery intelligence.** Personal baselines (typically 28 days) for HRV, resting heart rate, sleep duration and subjective wellness, with normal/meaningful/stale/conflicting evidence states and plain-language context.
- **Recovery signals.** Sleep, resting heart rate, HRV and daily steps can come from Android Health Connect when you grant permission field by field; daily check-ins capture sleep, mood, soreness, energy, motivation and perceived recovery without needing a wearable.
- **Readiness in context.** A 14-day trend, your usual range and practical training context on Home, Train and Progress. It is general training guidance — not a diagnosis, prediction or medical advice.
- **Muscle and balance views.** A 19-muscle anatomical map, direct and assisting credits, weekly trends and a strength/cardio balance view show where the load is going.

<table>
  <tr>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/recovery-dark.png" width="100%" alt="Recovery screen showing readiness 85 out of 100, usual range and 14-day readiness trend">
      <br><sub><strong>Recovery.</strong> Readiness against your own usual range and trend.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/training-load-dark.png" width="100%" alt="Training load detail showing resistance and cardio conditioning load points and a six-week workload chart">
      <br><sub><strong>Training load.</strong> Resistance and cardio load kept distinct.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/muscle-heatmap-dark.png" width="100%" alt="Muscle load screen showing a front and back anatomical body heatmap highlighting trained muscles">
      <br><sub><strong>Muscle map.</strong> Where your working sets actually went.</sub>
    </td>
  </tr>
</table>

## Plans and programming

Follow a proven structure or build your own. Plans are multi-week programs; routines are reusable session templates — OpenHybrid keeps the two clearly separate.

- **58 built-in programs** spanning hybrid, strength, hypertrophy, powerlifting, running, HYROX and general fitness, with filters, collections, comparison and projected schedules.
- **A real program studio.** Edit Plan → Week → Day, set targets, rest and graded effort ranges, choose a progression style, add week modifiers, drag or move days, copy weeks forward and review live analysis.
- **Flexible scheduling.** Move a planned day, start an unscheduled session, use a routine, or log a one-off workout without rewriting the plan. Adherence and completion are calculated from what actually happened.
- **Plan portability.** Import and export plan JSON, routine JSON and a versioned training-context brief. The external-coach/AI exchange is file-based only: nothing is sent automatically and OpenHybrid has no runtime AI connection.
- **Equipment-aware planning.** Match plans to your equipment and active profile so prescriptions make sense at your gym or at home.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/readme/plans-light.png" width="100%" alt="Plans home in Light theme showing the active openHybrid Foundations program, weekly schedule and a personal plan">
      <br><sub><strong>Your active plan.</strong> Schedule, adherence, milestone and personal plans in one view.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/readme/plans-dark.png" width="100%" alt="Plans home in Studio dark theme showing the active program and its weekly split">
      <br><sub><strong>Program studio.</strong> The same clarity in Studio dark.</sub>
    </td>
  </tr>
</table>

> **Plans 3.0** is included from version 0.33.0: a weekly training calendar, executable workout copies, independent weekly layouts, a configurable progression hierarchy, hybrid activity scheduling/tracking and plan analytics.

## Exercise library

Search, understand and compare movements without leaving your training log. The library is built for discovery first and stays honest about what has been reviewed.

- **5,718 searchable entries** — 163 curated core exercises plus 5,555 imported catalogue entries — with aliases, equipment and muscle filters, favourites, recents, “My exercises” and custom exercises.
- **185 complete written guides** covering every exercise used in bundled programs: setup, execution, breathing, cues, common mistakes and authored safety notes. Imported metadata-only entries are clearly marked as having no reviewed guidance; there are no demonstration videos or photo animations.
- **Anatomy-led discovery.** Original front/back anatomical illustrations with 19 muscle regions, primary/secondary/supporting credits and tap or keyboard selection.
- **Exercise detail that connects to your history.** Best working set, all-time statistics, estimated 1RM chart, recent sets, setup comparability, personal bests, notes, ranked alternatives with reasons, custom metadata, safe rename and archive.
- **Consistent everywhere.** The same exercise identity powers logging, progression, muscle analytics, records and sharing.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/readme/library-light.png" width="100%" alt="Exercise library in Light theme showing search, filters and a list of exercises with personal records">
      <br><sub><strong>Search-first discovery.</strong> Reviewed exercises rise to the top; metadata-only entries stay clearly separated.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/readme/exercise-technique-dark.png" width="100%" alt="Back Squat technique guide in Studio dark showing setup, step-by-step execution and breathing guidance">
      <br><sub><strong>Reviewed technique.</strong> Original written setup, execution and safety guidance.</sub>
    </td>
  </tr>
</table>

## Progress and analytics

Every chart reads the work you actually logged. Estimates are labelled as estimates, direct records are distinguished from projections, and setup or calculation differences never compete in the same record bucket.

- **Strength analytics.** Estimated 1RM trends, training volume, sets, reps, top loads, personal-record history, direct set records, exercise drilldowns and comparable setup cohorts.
- **Progress hub.** Momentum overview, pinned exercises, records book, consensus calendar and year heatmap, muscle distribution and weekly muscle load, consistency, reviews by week/month/year and block review.
- **Custom reporting.** Ranges from 7 days, 30 days, 3 months, 1 year and all time to a custom date window, with previous-period comparisons, interactive charts, keyboard/touch readout and data tables.
- **Body composition.** Bodyweight with goal and weekly rate, 14 tape-measure sites (neck to calves), entered body-fat percentage, local progress photos with side-by-side and split comparison, and CSV import/export.
- **Share and export.** Share Studio currently exports designed workout images; charts remain on device unless you choose to share them.

<table>
  <tr>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/progress-dark.png" width="100%" alt="Progress dashboard in Studio dark showing volume trend, previous-period line and a personal record">
      <br><sub><strong>Progress.</strong> Momentum, previous-period comparison and genuine records.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/exercise-analytics-light.png" width="100%" alt="Barbell Bench Press analytics in Light theme showing latest session, estimated 1RM and total volume">
      <br><sub><strong>Exercise analytics.</strong> Estimated 1RM, volume and comparable history.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/bodyweight-dark.png" width="100%" alt="Body weight screen in Studio dark showing weight trend, goal line, measurements and weekly rate">
      <br><sub><strong>Body metrics.</strong> Weight, goal, rate and measurements over time.</sub>
    </td>
  </tr>
</table>

## Connected athlete

OpenHybrid is local-first, so integration is deliberately narrow, optional and transparent about its platform limits.

- **FIT import — web and Android.** Import Garmin, Wahoo, Coros, Zwift or other `.fit` activity files up to 20 MB locally. Preview the classification, resolve duplicates, attach a recording to an existing workout or keep it standalone; sensor streams stay in local IndexedDB and original FIT files are not retained.
- **Android Health Connect — read only.** Grant only the fields you want: steps, sleep, resting heart rate and HRV. Denying or revoking permission never deletes training history. Health Connect readings feed recovery and daily summaries alongside your own check-ins.
- **Activity matching.** When an imported recording and an OpenHybrid workout describe the same session, review a side-by-side comparison and link, keep separate or ignore. Same-day activities stay distinct; nothing is double-counted.
- **Garmin Connect sync — optional experimental integration in the Android beta APK and Garmin-enabled builds.** The web app does not include Garmin Connect account sync. The public **OpenHybrid 0.42.0 Android beta** is built with the optional Garmin Connect Personal API bridge compiled in, and it stays disabled until each user chooses to configure it in Settings → Connected apps with **their own** Garmin Personal API key on the device. The key and cached token are encrypted with Android Keystore, never included in backups/exports/logs and never sent to an OpenHybrid server. Sync is read-only and direct from the device to Garmin; no Garmin watch app is released. OpenHybrid is not affiliated with, endorsed by, sponsored by or certified by Garmin, and no Garmin endorsement or completed legal review is implied. Garmin's Personal API is intended for personal, non-commercial use and is subject to Garmin's own terms; review them before configuring a key. Local source builds keep the bridge off unless built with `-Popenhybrid.garminPersonal=true`. Live Garmin usage requires your own Personal API key and account; provider availability and terms apply.
- **Share sheet and files — Android.** Native share sheet for workout images, plus Android's document picker/folder access for backups.
- **Maps.** Route maps default to offline SVG/Route only with no third-party requests; Hidden removes them. Interactive maps use the exact OpenStreetMap tile host (`https://tile.openstreetmap.org`) only after explicit, device-local consent that explains the provider/data boundary and can be revoked in Settings → Data & backup → Maps & route privacy. Live, recap and activity maps share the same preference, and tile consent never travels in backups or merges.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/readme/connected-services-dark.png" width="100%" alt="Connected services screen showing Health Connect connected, activity matching, FIT import and data diagnostics">
      <br><sub><strong>Connected services.</strong> Health Connect, FIT import and matching stay under your control.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/readme/history-light.png" width="100%" alt="Activity History in Light theme listing run, strength and walk records with filters and search">
      <br><sub><strong>History.</strong> One exact record for every strength session, run, walk and imported activity.</sub>
    </td>
  </tr>
</table>

## Privacy and data ownership

Privacy is the architecture, not a setting.

- **No account, backend or OpenHybrid cloud.** No sign-up, no sync server, no advertising SDK, no first-party analytics or crash reporter. The hosted web app is a static site; standard HTTP request metadata is still processed by its CDN/host, and map tiles are requested from OpenStreetMap only after you explicitly allow interactive map tiles.
- **On-device storage.** App state lives in `localStorage`; routes, sensor streams and progress photos live in IndexedDB. Android adds an app-private atomic state mirror and disables Android cloud backup so data does not leave the device behind your back.
- **Optional permissions.** Location is used only while a GPS run is active; Health Connect is read-only and field-by-field; notifications and exact alarms are optional. Denying a permission does not delete existing training data.
- **Encrypted backups.** Create a password-protected encrypted export using PBKDF2-HMAC-SHA-256 (600,000 iterations) and chunked AES-256-GCM, compact or comprehensive. Restore shows a preview of contents, coverage and conflicts before anything is changed.
- **Your own server, if you want one.** On Android, encrypted automatic backups can upload to any HTTPS WebDAV/Nextcloud server you configure, with credentials sealed in Android Keystore and never included in app state, exports, logs or backups. Browsers support session-only manual WebDAV connections; Android folder backups are explicitly labelled unencrypted.
- **Portable by design.** Export and import OHB archives, legacy JSON, strength/cardio CSV, bodyweight and measurement CSV, plan JSON and routine JSON. Progress photos use a separate ZIP; original FIT binaries are never stored. Backups exclude credentials, encryption passwords and keys.
- **Honest health language.** OpenHybrid provides general fitness information and training context. It is not a medical device, diagnosis, treatment plan or substitute for a clinician.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/readme/backup-light.png" width="100%" alt="Data and backup settings in Light theme showing encrypted backup, compact backup, backup contents and automatic backup options">
      <br><sub><strong>Data &amp; backup.</strong> Plain OHB archives, encrypted exports and restore previews.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/readme/activity-strength-dark.png" width="100%" alt="Detailed strength activity in Studio dark showing saved workout volume, sets, duration and personal records">
      <br><sub><strong>Saved records.</strong> Completed work, edits, notes and records stay exact over time.</sub>
    </td>
  </tr>
</table>

## Android, offline and personalisation

- **Installable offline PWA.** The first visit needs a connection; after that the app cache works offline and updates on the next online launch. The strict service-worker precache is generated from an allowlisted production root.
- **Android app (public beta).** Android 8.0+ (API 26) with a thin Kotlin WebView shell adds native GPS background recording, closed-app rest alerts, Health Connect, notification reminders, the share sheet, document/folder backup access and encrypted scheduled WebDAV backup. The web app and Android app share the same application code and data format; the signed **0.42.0 Athlete Dashboard Public Beta** APK is available from [GitHub Releases](https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.42.0) (see [Availability and roadmap](#availability-and-roadmap)).
- **Appearance & personalisation.** Follow system, Light, Dark or true-black AMOLED; neutral or tinted surfaces; twelve named accents plus custom colour; nine original Android launcher icons with verified switching and rollback (preview-only on web/PWA); optional seasonal themes; three text sizes, reduced-motion support and haptic feedback.
- **Your units and layout.** kg/lb, km/mi, cm/in, Monday or Sunday week start, configurable equipment profiles, and customisable Home and Progress modules.
- **Optional modules.** Hide Running & GPS, Fasting, Health Connect or Recovery & Load without deleting their data. Presets adjust training layout only and never switch connected Health/Garmin state; Health-off also pauses native background sync until re-enabled.
- **Reliable local data.** Validated restore previews, encrypted backups and quota-aware saves keep existing training records, presets, layouts and health preferences through upgrades; immutable cache and storage identities preserve installed PWAs across releases.

## Install and get started

### 1. Open the web app

1. Visit **[openhybrid.app/demo](https://openhybrid.app/demo)** to explore a populated sample athlete without creating a profile, or **[openhybrid.app](https://openhybrid.app/)** to start your own.
2. Complete onboarding — choose your units and required profile fields.
3. Use your browser’s **Install app** or **Add to Home Screen** action for the offline PWA experience.

Your training lives in that browser/device. Go to **Settings → Data & backup** to create a backup before clearing site data, changing browser or moving device.

### 2. Android (public beta APK)

Download the signed **OpenHybrid 0.42.0 — Athlete Dashboard** release for Android 8.0+ from GitHub:

- [OpenHybrid-0.42.0.apk](https://github.com/openhybrid-app/OpenHybrid/releases/download/v0.42.0/OpenHybrid-0.42.0.apk) — **5,134,827 bytes**; SHA-256 `38ca64e493d11453e3c03ea116bee484a92967e4da93677638345ff8f684df4a`
- [SHA256SUMS.txt](https://github.com/openhybrid-app/OpenHybrid/releases/download/v0.42.0/SHA256SUMS.txt)
- [Release notes, installation/upgrade guidance and known beta limitations](https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.42.0)
- [0.42.0 live production screenshot gallery](docs/release-0.42.0/gallery/index.html)

Back up existing training first in **Settings → Data & backup**, verify the checksum, then open the APK and allow installation from that browser/file manager. Installing over a signed 0.41.1 (versionCode 1663) or earlier public build, or over earlier 0.42.0/1665 builds, uses the same package (`app.openhybrid.android`) and signing certificate (SHA-256 `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`), so Android treats it as an upgrade and preserves your data; keep your backup regardless. After launch, complete onboarding or choose **Restore from backup** on the welcome screen. Existing installations remain on Classic and receive the one-time New-dashboard introduction.

There is **no Play Store listing** and the AAB is not distributed publicly. The complete Android 8.0+ source remains in `android/` with local build and test commands in [CONTRIBUTING.md](CONTRIBUTING.md). The public 0.42.0 beta APK is built with the optional Garmin Connect Personal API bridge compiled in (disabled until you enter your own key). Physical Pixel 8 Pro acceptance and live Garmin/Health Connect validation remain separate post-release manual owner gates; live Garmin/Health Connect usage depends on each user's account, permissions and provider availability. The public web app is the quickest way to try features that do not need native Android bridges; background GPS recording, Health Connect, closed-app rest alerts, native workout notifications and scheduled encrypted remote backup require the Android app.
### 3. Start training

- **First workout:** from Home, tap **Start workout** on Today’s session (or choose another workout in Train). Use the suggested set or type your own, tick each set as you go, rest, then **Finish** to save the review receipt. Your session appears in History and Progress.
- **First run:** Train or Home → Quick Start → **Run**. Grant location permission, then pause/resume and finish to save a route, splits and pace recap. On the web, keep the app in the foreground while tracking; Android keeps recording in the background.
- **Bring your history:** import JSON/CSV backups or FIT files from Settings/Connected services. Preview changes first; use Merge for selected categories or Replace with a fresh backup.
- **Protect your data:** Settings → Data & backup → **Create encrypted backup** and keep the file somewhere safe. Set up an encrypted WebDAV/Nextcloud backup on Android if you want scheduled off-device copies.

## Availability and roadmap

**Current version: 0.42.0** (schema v24; **Athlete Dashboard** on the Training Intelligence 0.41.2, Smarter Workout Logging & Interactive Maps 0.41.1, Advanced Programming 0.41.0 and Studio 3.0 foundation). The production web app at [openhybrid.app](https://openhybrid.app/) runs 0.42.0, and the signed **OpenHybrid 0.42.0 — Athlete Dashboard** Android APK (tag `v0.42.0`, `versionCode` 1665) is available as a [GitHub pre-release](https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.42.0). The 0.41.1 (`v0.41.1`, 1663), 0.41.0 (`v0.41.0`, 1662), 0.40.0 (`v0.40.0`, 1660), 0.39.0 (`v0.39.0`, 1659), 0.38.0 (`v0.38.0`, 1656), 0.37.1 (`v0.37.1`, 1655), 0.37.0 (`v0.37.0`, 1654) and earlier public betas and assets remain preserved. OpenHybrid remains in active pre-1.0 development; it is not a Play Store release or a stable `v1.0.0` release. Physical Pixel 8 Pro acceptance and live Garmin/Health Connect validation remain separate post-release owner manual gates. Privacy/terms drafts still require review before any store listing. Cloudflare Web Analytics is disabled on `openhybrid.app`; production `/` and `/demo` responses contain no beacon reference, strict CSP remains in place and no telemetry is collected.

**Provisional future roadmap directions (not implemented in 0.42.0):** 0.42.1 personalised visual experience; season planning and long-term athletic goals; connected health data centre; nutrition and body composition; optional self-hosting and cross-device synchronisation; explainable personalised coaching. These are maintained as provisional directions in [ROADMAP.md](ROADMAP.md) and are not part of this release.

- **Web app (PWA) — available now.** Installable offline app at [openhybrid.app](https://openhybrid.app/). The first visit needs a connection; after that it works offline and updates on the next online launch.
- **Interactive public demo — available now at [openhybrid.app/demo](https://openhybrid.app/demo).** A fictional athlete with sample workouts, programs, runs, routes and progress runs in a strictly isolated per-tab demo namespace, showcasing the improved workout logger, volume breakdown and multi-select picker, advanced programming plans, and sample GPS routes on an interactive map. Map tiles stay off by default and make zero external requests until you enable Interactive maps and allow tiles in Settings → Data & backup → Maps & route privacy. Native bridges, backups, imports/exports, GPS recording, connected services and external requests are disabled or simulated; nothing in the demo reads or changes a real profile.
- **Android 8.0+ app — public beta pre-release.** Download the signed `0.42.0` APK and `SHA256SUMS.txt` from [GitHub Releases](https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.42.0). This is a GitHub pre-release beta, not a Play Store listing; the AAB is retained privately.
- **Android-native capabilities — available in the Android public beta APK only.** Background GPS recording, closed-app rest alerts, read-only Health Connect, notification reminders, share sheet, document/folder backup access and scheduled encrypted WebDAV backup. They are not available in the public web demo, which shows simulated readings and sample routes instead.
- **FIT activity import — available on web and Android.** Local `.fit` parsing up to 20 MB with laps, splits, heart-rate zones, elevation, cadence, power, training effect, workout steps and route outlines where present. Sensor streams stay in IndexedDB; original FIT files are not retained.
- **Garmin Connect Personal API bridge — optional experimental Android beta integration.** Compiled into the public beta APK and source; disabled until each user supplies their own Personal API key, stored in Android Keystore and never sent to an OpenHybrid server or included in backups. Not in the web app; no Garmin watch app; not affiliated with or endorsed by Garmin, and no completed legal/Garmin approval is implied. Garmin's Personal API is subject to Garmin's own terms for personal, non-commercial use.
- **Not shipped:** Play Store listing, public AAB download, iOS app, watch app, runtime AI coaching, OpenHybrid accounts, cloud sync or backend, exercise demonstration videos or photo animations, and a stable `v1.0.0` release.

**Included in the 0.42.0 web app and Android public beta APK:** **Athlete Dashboard** — personalised Today with Training Brief, Why and readiness; seven-day activity strip with explicit state/duration/multi-session detail; configurable indicators/cards; five-item navigation (`Home · Train · History · Analytics · Plans`) with exact History overlay and four-tab alternative; Personalise further; Studio 3.0 theme/accent link; actual + estimated strength goals separated by observed evidence; portable goals/layout transfer with opt-in layout restore and reset preserving training/goals; nine-area Analytics (Overview, Strength, Load, F45 & Conditioning, Running, Recovery, Body, Motorsport, Consistency) with range presets, completed-week and custom dates, previous/next/latest, selectable series, aligned previous-period comparison, charts, accessible tables, method notes, drilldown and focus/Back restoration; interactive muscle map with direct/indirect credits and contributing exercises; fresh-install New default, existing-install Classic with dismissible once-only introduction and immediate reversible switching; strict fail-closed strength-goal validation (R16–R18); backup/restore/merge and schema v24 compatibility; consent-gated interactive maps and local-first privacy. Also includes the preserved 0.41.1 Smarter Workout Logging & Interactive Maps, 0.41.0 Advanced Programming & Progression, Studio 3.0 and earlier features. The interactive `/demo` fictional athlete remains isolated per tab and opens directly into the New dashboard. Earlier 0.41.1, 0.41.0, 0.40.0, 0.39.0, 0.38.0, 0.37.1, 0.37.0, 0.36.1, 0.36.0, 0.35.0 and 0.34.0 GitHub pre-releases and assets remain preserved unchanged. See the [0.42.0 release notes](docs/release-notes/0.42.0.md); preserved notes include [0.41.1](docs/release-notes/0.41.1.md), [0.41.0](docs/release-notes/0.41.0.md), [0.40.0](docs/release-notes/0.40.0.md), [0.39.0](docs/release-notes/0.39.0.md), [0.38.0](docs/release-notes/0.38.0.md), [0.37.1](docs/release-notes/0.37.1.md) and [0.37.0](docs/release-notes/0.37.0.md).

## More screenshots

<details>
<summary><strong>Open the extended gallery</strong> — more themes, library and analytics captures</summary>

<br>

<table>
  <tr>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/home-dark.png" width="100%" alt="Home in Studio dark theme">
      <br><sub>Home · Studio dark</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/library-dark.png" width="100%" alt="Exercise library in Studio dark theme">
      <br><sub>Exercise library · Studio dark</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/exercise-detail-dark.png" width="100%" alt="Exercise overview for Back Squat in Studio dark">
      <br><sub>Exercise overview · Studio dark</sub>
    </td>
  </tr>
  <tr>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/muscle-load-dark.png" width="100%" alt="Muscle load weekly volume by muscle group in Studio dark">
      <br><sub>Muscle load · Studio dark</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshots/readme/running-analytics-light.png" width="100%" alt="Running analytics overview in Light theme">
      <br><sub>Running overview · Light</sub>
    </td>
  </tr>
</table>

</details>

## Athlete Dashboard (0.42.0) — live production screenshots

<table>
  <tr>
    <td width="33%" align="center">
      <img src="docs/release-0.42.0/gallery/today-390-dark.png" width="100%" alt="Live production 0.42.0 Athlete Dashboard Today in Studio dark on mobile">
      <br><sub><strong>Today · Studio dark.</strong> Brief, readiness, weekly strip and indicators.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/release-0.42.0/gallery/today-390-light.png" width="100%" alt="Live production 0.42.0 Athlete Dashboard Today in Light theme on mobile">
      <br><sub><strong>Today · Light.</strong> One token system across Light, Dark and AMOLED.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/release-0.42.0/gallery/personalise-1440.png" width="100%" alt="Live production 0.42.0 Personalise drawer for navigation, indicators, cards and goals">
      <br><sub><strong>Personalise further.</strong> Indicators, cards, goals, navigation and appearance.</sub>
    </td>
  </tr>
  <tr>
    <td width="33%" align="center">
      <img src="docs/release-0.42.0/gallery/analytics-strength-1440.png" width="100%" alt="Live production 0.42.0 Strength Analytics desktop with actual goal, observed working sets and chart">
      <br><sub><strong>Strength Analytics.</strong> Actual rep goal and separate estimated 1RM.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/release-0.42.0/gallery/analytics-running-1440.png" width="100%" alt="Live production 0.42.0 Running Analytics desktop with pace, cadence, efficiency and best efforts">
      <br><sub><strong>Running Analytics.</strong> Human-powered distance and cadence; motorised sport separate.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/release-0.42.0/gallery/upgrade-introduction-390.png" width="100%" alt="Live production 0.42.0 introduction dialog for existing installations">
      <br><sub><strong>Existing-install introduction.</strong> Classic stays active until chosen; switching is reversible.</sub>
    </td>
  </tr>
</table>

<sub>Genuine live captures from <a href="https://openhybrid.app/">openhybrid.app</a> running 0.42.0 (build <code>b55954c7f0338</code>, cache <code>openhybrid-v122-merge-h52cfaeb4241d</code>) with synthetic athlete data only. The complete 12-capture production gallery is at <a href="docs/release-0.42.0/gallery/index.html">docs/release-0.42.0/gallery/index.html</a>; the 62-entry build evidence gallery is at <a href="docs/design/athlete-dashboard-0.42/phase-b/previews/index.html">phase-b/previews/index.html</a>.</sub>

## Smarter Workout Logging & Interactive Maps (0.41.1)

<table>
  <tr>
    <td width="33%" align="center">
      <img src="docs/release-0.41.1/gallery/after/08-volume-explanation-sheet--390-dark.png" width="100%" alt="Active workout volume breakdown sheet showing working volume, per-exercise contributions, structured working-set equivalents and warm-up exclusions">
      <br><sub><strong>Working-volume breakdown.</strong> Tap the Volume total for per-exercise accounting, then jump back to a card. Warm-ups and partial sides stay honest.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/release-0.41.1/gallery/after/02-multi-select-picker--390-dark.png" width="100%" alt="Multi-select exercise picker with three staged exercises, reorder and remove controls and an Add 3 exercises action">
      <br><sub><strong>Multi-select picker.</strong> Stage, reorder or remove several exercises and add them all in one save.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/release-0.41.1/gallery/after/11-interactive-map--390-dark.png" width="100%" alt="Interactive activity map after explicit tile consent showing real OpenStreetMap tiles, route overlay and map controls">
      <br><sub><strong>Interactive maps, by consent.</strong> Offline Route only by default; real OpenStreetMap tiles after explicit device-local consent.</sub>
    </td>
  </tr>
</table>

<sub>Released-build 0.41.1 captures from the deterministic synthetic gallery. Map captures use real OpenStreetMap tiles after explicit in-context consent; route-only views make no tile requests. All 77 after captures (15 views across mobile, tablet, desktop, light/dark and 320px) are indexed in the [screenshot gallery](docs/screenshots/readme/README.md#smarter-workout-logging--interactive-maps-0411-captures) and the [0.41.1 visual acceptance gallery](docs/release-0.41.1/gallery/index.html).</sub>

## Advanced Programming & Progression (0.41.0)

<table>
  <tr>
    <td width="33%" align="center">
      <img src="docs/release-0.41.0/screenshots/03-set-plan-builder-drop-chain.png" width="100%" alt="Set plan builder editing a structured drop-chain set with templates, validation and Save/Cancel">
      <br><sub><strong>Set plan builder.</strong> Structured sets and segments, per-set targets, rest and tempo with Undo and zero-write Cancel.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/release-0.41.0/screenshots/09-why-this-target.png" width="100%" alt="Why this target explanation sheet showing result, last time, policy, evidence, equipment and adjustment actions">
      <br><sub><strong>Why this target.</strong> One explanation sheet for result, evidence, policy, rounding, notes and session overrides.</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/release-0.41.0/screenshots/11-session-receipt.png" width="100%" alt="Finished-session receipt showing 1,060 kg volume, two working-set equivalents, next target Why and reduced-training marker">
      <br><sub><strong>Truthful receipt.</strong> Segment volume counted once, one working-set equivalent per structured parent, frozen next-target explanation.</sub>
    </td>
  </tr>
</table>

<sub>Additional 0.41.0 captures — target sheet, training-max manager, progression rules, weekly deload preview, settings rows and session override — are listed in the [screenshot gallery](docs/screenshots/readme/README.md#advanced-programming--progression-0410-captures).</sub>

## For contributors

OpenHybrid is vanilla JavaScript ES modules and plain CSS in a PWA, wrapped by a small Kotlin Android WebView shell. There is no bundler, framework, backend or account system.

```bash
npm ci                  # Node.js 20.19+ or 22.12+
npm run verify          # typecheck, version/build-id/precache checks, guards, unit tests, smoke
npm run browser:verify  # real-Chromium product checks
npm run preflight       # verify plus the full browser suite
```

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup and workflow, [AGENTS.md](AGENTS.md) and [ACCEPTANCE_CRITERIA.md](ACCEPTANCE_CRITERIA.md) for module ownership, design rules and verification gates, and the [Code of Conduct](CODE_OF_CONDUCT.md). Contact, support and security channels are listed under [Contact and support](#contact-and-support) — never post credentials, exploit details, personal health data or precise locations publicly.

## Technical documentation

- [Product direction](PRODUCT.md) — purpose, priorities and explicit non-goals
- [Architecture](ARCHITECTURE.md) and [engineering contracts](docs/ENGINEERING_CONTRACTS.md) — module ownership, data boundaries and invariants
- [Studio design system](DESIGN_SYSTEM.md) — tokens, components, layout and visual references
- [Roadmap](ROADMAP.md) and [delivery view](docs/IMPROVEMENT_ROADMAP.md) — current priorities and delivered foundations
- [Handoff](HANDOFF.md) — current baseline, operations and remaining human gates
- [Acceptance criteria](ACCEPTANCE_CRITERIA.md) — implementation, test and visual gates
- [Agent and contributor instructions](AGENTS.md) — repository workflow, roles and release gates
- [Architecture decisions](docs/ARCHITECTURE_DECISIONS.md) — WebView and Android data-safety ADRs
- [WebView threat model](docs/security/webview-threat-model.md) — trust boundaries and bridge hardening
- [Exercise library notes](docs/EXERCISE_LIBRARY.md) — catalogue layers, provenance and licensing
- [Interactive public demo](docs/demo-mode.md) — `/demo` isolation, synthetic dataset, side-effect blocks and verification
- [Phase 4B daily coaching correctness](docs/design/phase4b-daily-coaching-correctness/README.md) — effective day, shared disposition, baseline/deload/override/adaptation correctness and regression evidence
- [Studio 3.0 design, delivery and galleries](docs/design/studio-3.0/README.md) — Phase 4C production appearance, personalisation, corrective pass and evidence index
- [Studio 2.0 design system, inventory and verification](docs/design/studio-2.0/README.md) — preserved tokens, components, responsive architecture, exhaustive destination register, galleries and evidence
- [Phase 3 adaptive planning design and verification](docs/design/phase3-adaptive-planning.md) — adaptive scheduling, environments, substitutions, fit-to-time, retention, quick builder, return-after-break and release evidence
- [Phase 2 personalisation design and verification](docs/design/phase2-personalisation.md) — experiences, workout views, weight choices and preserved release evidence
- [Release notes](docs/release-notes/0.42.0.md) — current 0.42.0 Athlete Dashboard release; preserved [0.41.1](docs/release-notes/0.41.1.md), [0.41.0](docs/release-notes/0.41.0.md), [0.40.0](docs/release-notes/0.40.0.md), [0.39.0](docs/release-notes/0.39.0.md), [0.38.0](docs/release-notes/0.38.0.md), [0.37.1 hotfix](docs/release-notes/0.37.1.md) and [0.37.0 feature release](docs/release-notes/0.37.0.md)
- [0.42.0 release record](docs/release-0.42.0/README.md) and [live production screenshot gallery](docs/release-0.42.0/gallery/index.html) — release identity, verification, production acceptance, upgrade/rollback and screenshots
- [Athlete Dashboard design, architecture and evidence](docs/design/athlete-dashboard-0.42/README.md) — model, persistence contract, correction registers, 153-Critical capability register and 62-entry build gallery
- [0.41.1 release record](docs/release-0.41.1/README.md) and [visual acceptance gallery](docs/release-0.41.1/gallery/index.html) — preserved Smarter Workout Logging & Interactive Maps evidence
- [0.41.0 advanced programming design package](docs/design/advanced-programming-0.41/README.md) — canonical model, progression specification, UX, migration and implementation evidence
- [Studio 3.0 production report](docs/design/studio-3.0/phase-4c/PRODUCTION_REPORT.md) — corrective pass, verification and 0.40.0 release record
- [Studio 3.0 visual acceptance matrix](docs/design/studio-3.0/phase-4c/VISUAL_ACCEPTANCE_MATRIX.md) — per-destination comparison against the approved Phase B.1 reference
- [Studio 3.0 destination register](docs/design/studio-3.0/phase-b.1/DESTINATION_REGISTER.md) — 133 declared destinations including the 0.40.0 Appearance routes
- [Deployment and CI/CD](docs/DEPLOYMENT.md) — production web deployment, protected checks, signing and rollback
- [Phase 1 device acceptance](docs/android-phase-1-device-checklist.md) — concise Pixel 8 Pro checklist
- [Versioning and releases](docs/versioning.md) — semantic versioning, build identity and release gates

## Contact and support

- **General and project enquiries:** [contact@openhybrid.app](mailto:contact@openhybrid.app)
- **User support:** [support@openhybrid.app](mailto:support@openhybrid.app)
- **Bug reports:** [GitHub Issues — bug report](https://github.com/openhybrid-app/OpenHybrid/issues/new?template=bug_report.yml)
- **Feature requests:** [GitHub Issues — feature request](https://github.com/openhybrid-app/OpenHybrid/issues/new?template=feature_request.yml) (GitHub Discussions are not currently enabled)
- **Security vulnerabilities:** report privately to [security@openhybrid.app](mailto:security@openhybrid.app) or via [GitHub private vulnerability reporting](https://github.com/openhybrid-app/OpenHybrid/security/advisories/new). Never post exploit details, credentials or personal health data in a public issue; see [SECURITY.md](SECURITY.md).

Maintainers reply on a best-effort basis with no response-time guarantee. Do not send training backups, health records, credentials, API keys, precise locations or device identifiers to any support address; use synthetic examples and include only the public version/build from Settings → About when needed. See [SUPPORT.md](SUPPORT.md) for the full channel guide.

## Support OpenHybrid

OpenHybrid is free, open source and independently developed. If it has become part of your training routine, you can help support its continued development by buying me a coffee.

<p>
  <a href="https://ko-fi.com/openhybrid"><img src="docs/screenshots/readme/support-ko-fi.svg" alt="Buy me a coffee for OpenHybrid on Ko-fi" width="236" height="44"></a>
</p>

Every contribution is appreciated. All features remain available to everyone. Support is completely optional: there are no supporter-only tiers, pop-ups, reminders, homepage banners or post-workout prompts, and the app embeds no payment widget, script or tracking pixel. The link opens Ko-fi in your browser only when you choose it.

## License

Copyright (C) 2026 the openHybrid contributors.

OpenHybrid is free software licensed under the [GNU Affero General Public License v3.0 only](LICENSE) (`AGPL-3.0-only`). Contributions are accepted under the same licence. Third-party notices and attributions are in [NOTICE.md](NOTICE.md). Source code, issues and release status live at [github.com/openhybrid-app/OpenHybrid](https://github.com/openhybrid-app/OpenHybrid).
