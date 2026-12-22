# OpenHybrid product improvement roadmap

*Canonical delivery view for the fresh public repository. Dated internal
development history is intentionally not carried into this public source export.*

## Current delivery view

The current application baseline is **0.33.0**, schema v23, with local-first
training data, 87 real-Chromium product checks, 512 declared navigation intents
and a staged production allowlist. Public Android release publication is paused
until maintainers complete repository CI configuration, signing-secret setup and
explicit release approval. The web app is deployed to `https://openhybrid.app`.

## Delivered foundations

| Area | Scope |
| --- | --- |
| Plans | 58-program catalogue, weekly training calendar, executable workout copies, independent weekly layouts, progression hierarchy, hybrid activities and plan analytics |
| Exercises | 163 canonical exercises plus ~5,555 catalogue entries, 185 reviewed instruction sets, 19-muscle anatomy map and exercise analytics |
| Workout | Studio active cockpit, overlay rest dock, pause/resume, native Android notifications, canonical finish review, work set/RIR/RPE logging and independent sides |
| Settings | Seven-category Settings 3.0 directory with search, previews, preserved preferences, notification controls, data/backup and About |
| Progress & recovery | Strength/running analytics, body composition, recovery intelligence from personal baselines, hybrid training load and muscle load |
| Data & portability | Schema v23 additive migration, encrypted OHB/JSON backups, CSV/FIT/plan/routine import-export, restore previews, local Android mirror and WebDAV optional backup |
| Android | Tight WebView shell, GPS background run recording, Health Connect read-only fields, native notification/rest/reminder support, optional Garmin Connect Personal API bridge behind a build flag |

## Active engineering priorities

1. **Release establishment:** configure required CI checks, CodeQL, dependency
   review, secret scanning, branch protection, release guards and preview
   deployment in the fresh repository; keep public release publication disabled
   until explicitly approved.
2. **Device validation:** physical Android acceptance for insets/cutout/keyboard,
   notifications/lock-screen/OEM behaviour, pause/rest persistence, Live Updates
   promotion/fallback and live Garmin/Health Connect behaviour.
3. **Accessibility and quality:** continue keyboard/focus, 320/390/412px and
   200% text audits; keep browser and Android regression gates green.
4. **Documentation and legal:** maintain architecture/contracts and have
   privacy/terms drafts reviewed before store submission.

## Real device gate

Physical Android sensors, permissions, alarms, notification behaviour and
Garmin/Health Connect account validation remain human/device gates; automated
CI and emulator tests do not substitute for them. Device checklists are under
`docs/android-*`.
