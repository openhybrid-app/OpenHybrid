# Navigation and destination preservation

Phase A requirement: preserve every existing production feature and navigation destination, and state where each function lives in the 0.42 experience. This audit is against the verified public 0.41.2 baseline (`fb284d36`, PR #43 squash merge). **No production destination, action intent, screen, test or CSS file was changed by this Phase A work.** The preview lives only under `prototype/athlete-dashboard-0.42/` and `docs/design/athlete-dashboard-0.42/`.

## Summary from `js/navigation/destinations.js`

- **140 destinations**: 4 tabs, 5 faces, 74 screens, 57 sheets.
- **Status**: 125 live, 4 aliases, 11 declared orphans, 0 retired.
- **Module gates**: none 115, recovery 9, running 9, fasting 2, health 5.
- **Action intents**: 552 (registry untouched; preview has no production `data-action` attributes and is outside the staged web root).
- **Primary bottom tabs (4)**: `home` → `home`, `workout` → `train`, `analytics` → `progress`, `program` → `plans`. Landing map: `train` → `train/landing`, `progress` → `progress/hub`, `plans` → `plans/home`. Settings is the Home gear; History is an exact-record overlay route, not a fifth tab.

## Approved mockup navigation vs production preservation

| Mockup element | Production contract preserved in 0.42 | Where it lives |
| --- | --- | --- |
| Header nav (`Home`, `Train`, `Plans`, `History`, `Analytics`) and mobile fixed bottom nav | **Four** bottom destinations remain `Home`, `Train`, `Progress`, `Plans` (AGENTS.md / DESIGN_SYSTEM.md). History remains the exact-record overlay reached from Home “View week →”, Progress History, recaps and notifications. `Analytics` is the existing Progress tab label. | Preview renders the four production destinations in the mockup header/bottom-nav visual language and adds a **prominent persistent History header action** (R7) that opens Week/History on every screen and breakpoint. The review switch uses plain `Today / Week / Progress` labels (concept prefixes removed; Today = Home, Week = History, Progress = Analytics). No production destination or action intent changed. |
| Avatar/profile circle | Settings remains the Home gear; Profile is a Settings screen. | Preview avatar opens the in-memory Personalisation & appearance sheet; production keeps Home gear → Settings → Profile. |
| “Today’s workout” hero CTA “View workout →” | Today decision comes from `buildTodayCardModel` / `resolveEffectiveDay`. Production keeps one primary action (`start-today-workout`, `resume`, `choose plan`, etc.). | Preview links to a read-only Train surface preview; production keeps the shipped logger. |
| “View week →” / Week / History | Existing full-screen History overlay (`history/activities`) with list/calendar, search/filter, detail, edit, delete+Undo, repeat, share, rename. | Week preview maps to History: canonical session list, modality filters, search, day and activity drill-downs; no mutation in preview. |
| Progress / Analytics | Existing Progress hub with 9 bands and 24 real screens; ranges `7D/30D/3M/1Y/All/custom`. | Progress preview uses the same range vocabulary, equal-length previous-period comparison, dynamic configured chart metrics (no fixed bench/5K), actual/estimated goals and nine expandable analytical modules; every deeper drill-down points to preserved production owners. |
| Card + indicator customisation | Existing `settings.ui.home` order/hidden + `settings.studio3` appearance. | Preview reuses `normalizeUi`, `orderedCards`, `moveCard`, `setCardVisible`, `resetSurface` and Studio 3 accent tokens; preview-only in-memory performance indicator order/replacement/hide is proposed for separate production persistence approval (`11-remaining-limitations.md` §2.2). |

## Complete destination register (140)

| # | Destination id | Kind | Status | Label | Module gate | Parent | Owner | 0.42 access / preservation |
| ---: | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `home` | tab | live | Home | — | — | `js/home.js` | Home tab (Today) — protected daily decision + readiness |
| 2 | `train` | tab | live | Train | — | — | `js/train/view-train-landing.js` | Train tab — preserved landing/cockpit/library faces |
| 3 | `progress` | tab | live | Progress | — | — | `js/analytics.js` | Progress tab — existing hub; 0.42 dashboard surfaces link into existing Progress destinations |
| 4 | `plans` | tab | live | Plans | — | — | `js/programs/library.js` | Plans tab — preserved plans, editor, calendar, analytics |
| 5 | `settings` | screen | live | Settings | — | — | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 6 | `profile` | screen | live | Profile | — | settings/athlete | `js/athlete-profile.js` | Progress tab / existing drill-down route — unchanged |
| 7 | `settings/athlete` | screen | live | Profile | — | settings | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 8 | `settings/training` | screen | live | Training | — | settings | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 9 | `settings/connected-apps` | screen | live | Connected apps | — | settings | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 10 | `settings/notifications` | screen | live | Notifications | — | settings | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 11 | `settings/personalisation` | screen | live | Appearance | — | settings | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 12 | `settings/data-storage` | screen | live | Data & privacy | — | settings | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 13 | `settings/app-support` | screen | live | About | — | settings | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 14 | `train/landing` | face | live | Train | — | train | `js/train/view-train-landing.js` | Train tab — preserved landing/cockpit/library faces |
| 15 | `train/library` | face | live | Exercises | — | train/landing | `js/exercises/view-library.js` | Train tab — preserved landing/cockpit/library faces |
| 16 | `train/exercise` | face | live | Exercise | — | train/library | `js/exercises/view-library-detail.js` | Train tab — preserved landing/cockpit/library faces |
| 17 | `train/cockpit` | face | live | Active workout | — | train/landing | `js/workout.js` | Train tab — preserved landing/cockpit/library faces |
| 18 | `progress/hub` | screen | live | Progress | — | progress | `js/analytics/views/view-progress-hub.js` | Progress tab — existing hub; 0.42 dashboard surfaces link into existing Progress destinations |
| 19 | `progress/strength` | screen | live | Strength | — | progress/hub | `js/analytics/views/view-strength.js` | Progress tab / existing drill-down route — unchanged |
| 20 | `progress/strength_pr` | screen | live | Records | — | progress/hub | `js/analytics/views/view-strength.js` | Progress tab / existing drill-down route — unchanged |
| 21 | `progress/strength-metric` | screen | live | Strength metric | — | progress/strength | `js/analytics/views/view-strength-metric.js` | Progress tab / existing drill-down route — unchanged |
| 22 | `progress/strength-volume` | screen | live | Volume | — | progress/hub | `js/analytics/views/view-strength-volume.js` | Progress tab / existing drill-down route — unchanged |
| 23 | `progress/weekly-volume` | screen | orphan | Weekly volume (declared orphan: alias of progress/strength-volume) | — | progress/strength-volume | `js/analytics/views/view-strength-volume.js` | Progress tab / existing drill-down route — unchanged |
| 24 | `progress/strength-volume-trends` | screen | orphan | Volume trends (declared orphan: alias of progress/strength-volume) | — | progress/strength-volume | `js/analytics/views/view-strength-volume.js` | Progress tab / existing drill-down route — unchanged |
| 25 | `progress/gym-performance` | screen | orphan | Gym performance (declared orphan: alias of progress/strength-volume) | — | progress/strength-volume | `js/analytics/views/view-strength-volume.js` | Progress tab / existing drill-down route — unchanged |
| 26 | `progress/exercise` | screen | live | Exercise | — | progress/strength | `js/analytics/views/view-strength-entity.js` | Progress tab / existing drill-down route — unchanged |
| 27 | `progress/muscle` | screen | live | Muscle | — | progress/muscle-load | `js/analytics/views/view-strength-entity.js` | Progress tab / existing drill-down route — unchanged |
| 28 | `progress/muscle-load` | screen | live | Muscle load | — | progress/hub | `js/analytics/views/view-muscle-load.js` | Progress tab / existing drill-down route — unchanged |
| 29 | `progress/set-effort` | screen | live | Set effort | — | progress/hub | `js/analytics/views/view-set-effort.js` | Progress tab / existing drill-down route — unchanged |
| 30 | `progress/bodyweight` | screen | live | Body weight | — | progress/hub | `js/analytics/views/view-bodyweight.js` | Progress tab / existing drill-down route — unchanged |
| 31 | `progress/measures` | screen | live | Measures | — | progress/hub | `js/analytics/views/view-measures.js` | Progress tab / existing drill-down route — unchanged |
| 32 | `progress/weekly-review` | screen | live | Review | — | progress/hub | `js/analytics/views/view-reviews.js` | Progress tab / existing drill-down route — unchanged |
| 33 | `progress/monthly-report` | screen | live | Review · Month | — | progress/hub | `js/analytics/views/view-monthly-report.js` | Progress tab / existing drill-down route — unchanged |
| 34 | `progress/year-review` | screen | live | Review · Year | — | progress/hub | `js/analytics/views/view-year-review.js` | Progress tab / existing drill-down route — unchanged |
| 35 | `progress/recovery` | screen | live | Recovery & load | recovery | progress/hub | `js/analytics/views/view-recovery.js` | Progress tab / existing drill-down route — unchanged |
| 36 | `progress/recovery-metric` | screen | live | Recovery metric | recovery | progress/recovery | `js/analytics/views/view-recovery-metric.js` | Progress tab / existing drill-down route — unchanged |
| 37 | `progress/recovery-performance` | screen | live | Recovery performance | recovery | progress/recovery-metrics | `js/analytics/views/view-recovery-performance.js` | Progress tab / existing drill-down route — unchanged |
| 38 | `progress/recovery-metrics` | screen | live | All recovery metrics | recovery | progress/recovery | `js/analytics/views/view-recovery-metrics.js` | Progress tab / existing drill-down route — unchanged |
| 39 | `progress/training-load` | screen | live | Training load | recovery | progress/recovery | `js/analytics/views/view-training-load.js` | Progress tab / existing drill-down route — unchanged |
| 40 | `progress/running` | screen | live | Running | running | progress/hub | `js/analytics/views/view-running.js` | Progress tab / existing drill-down route — unchanged |
| 41 | `progress/running-metric` | screen | live | Running metric | running | progress/running | `js/analytics/views/view-running-metric.js` | Progress tab / existing drill-down route — unchanged |
| 42 | `progress/run-performance` | screen | live | Run performance | running | progress/running | `js/analytics/views/view-run-performance.js` | Progress tab / existing drill-down route — unchanged |
| 43 | `progress/projections` | screen | live | Projections | running | progress/hub | `js/analytics/views/view-projections.js` | Progress tab / existing drill-down route — unchanged |
| 44 | `progress/fasting` | screen | live | Fasting | fasting | progress/hub | `js/analytics/views/view-fasting.js` | Progress tab / existing drill-down route — unchanged |
| 45 | `progress/hybrid-score` | screen | orphan | Hybrid Score (declared orphan: deep-link only) | — | progress/hub | `js/brain/hybrid-score/ui.js` | Progress tab / existing drill-down route — unchanged |
| 46 | `progress/recovery-score` | screen | alias | Recovery · Stats (alias of progress/recovery:stats) | recovery | progress/hub | `js/analytics.js` | Progress tab / existing drill-down route — unchanged |
| 47 | `progress/training-status` | screen | alias | Recovery · Stats (alias of progress/recovery:stats) | recovery | progress/hub | `js/analytics.js` | Progress tab / existing drill-down route — unchanged |
| 48 | `progress/load-focus` | screen | orphan | Recovery · Stats (declared orphan: alias of progress/recovery) | recovery | progress/hub | `js/analytics.js` | Progress tab / existing drill-down route — unchanged |
| 49 | `progress/stress-balance` | screen | orphan | Recovery · Stats (declared orphan: alias of progress/recovery) | recovery | progress/hub | `js/analytics.js` | Progress tab / existing drill-down route — unchanged |
| 50 | `progress/progress` | screen | alias | Review · Week (alias of progress/weekly-review:week) | — | progress/hub | `js/analytics.js` | Progress tab / existing drill-down route — unchanged |
| 51 | `progress/streak` | screen | alias | Review · Week (alias of progress/weekly-review:week) | — | progress/hub | `js/analytics.js` | Progress tab / existing drill-down route — unchanged |
| 52 | `progress/goal-progress` | screen | orphan | Review · Week (declared orphan: alias of progress/weekly-review) | — | progress/hub | `js/analytics.js` | Progress tab / existing drill-down route — unchanged |
| 53 | `progress/run-crossref` | screen | orphan | Running · Stats (declared orphan: alias of progress/running) | running | progress/hub | `js/analytics.js` | Progress tab / existing drill-down route — unchanged |
| 54 | `progress/vdot` | screen | orphan | Running · Stats (declared orphan: alias of progress/running) | running | progress/hub | `js/analytics.js` | Progress tab / existing drill-down route — unchanged |
| 55 | `progress/avg-pace` | screen | orphan | Running · Stats (declared orphan: alias of progress/running) | running | progress/hub | `js/analytics.js` | Progress tab / existing drill-down route — unchanged |
| 56 | `progress/weekly-summary` | screen | orphan | Review · Month (declared orphan: alias of progress/monthly-report) | — | progress/hub | `js/analytics.js` | Progress tab / existing drill-down route — unchanged |
| 57 | `settings/training.workout` | screen | live | Workout | — | settings/training | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 58 | `settings/training.progression` | screen | live | Progression | — | settings/training | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 59 | `settings/training.timers` | screen | live | Timer alerts | — | settings/training | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 60 | `settings/training.schedule` | screen | live | Plan & schedule | — | settings/training | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 61 | `settings/training.reminders` | screen | live | Reminders | — | settings/notifications | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 62 | `settings/once.units` | screen | live | Units & language | — | settings/personalisation | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 63 | `settings/once.equipment` | screen | live | Equipment | — | settings/training | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 64 | `settings/appearance` | screen | live | Appearance & Personalisation | — | settings/personalisation | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 65 | `settings/appearance/home` | screen | live | Customise Home | — | settings/appearance | `js/studio3/appearance-page.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 66 | `settings/appearance/icons` | screen | live | App icon | — | settings/appearance | `js/studio3/appearance-page.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 67 | `settings/appearance/seasons` | screen | live | Seasonal themes | — | settings/appearance | `js/studio3/appearance-page.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 68 | `settings/once.look` | screen | live | Look & Home | — | settings/personalisation | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 69 | `settings/once.modules` | screen | live | Modules | — | settings/training | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 70 | `settings/connections.integrations` | screen | live | Connected services | health | settings/connected-apps | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 71 | `settings/connections.diagnostics` | screen | live | Data diagnostics | health | settings/connected-apps | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 72 | `settings/connections.garmin` | screen | live | Garmin Connect | health | settings/connections.integrations | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 73 | `settings/connections.health-connect` | screen | live | Health Connect | health | settings/connections.integrations | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 74 | `settings/connections.matching` | screen | live | Activity matching | health | settings/connections.integrations | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 75 | `settings/data.backup` | screen | live | Data & backup | — | settings/data-storage | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 76 | `settings/about` | screen | live | About | — | settings/app-support | `js/settings/render.js` | Home gear → Settings overlay (routes/search/back unchanged) |
| 77 | `plans/home` | face | live | Plans | — | plans | `js/programs/library.js` | Plans tab — preserved plans, editor, calendar, analytics |
| 78 | `plans/browse` | screen | live | Browse | — | plans/home | `js/programs/library.js` | Plans tab — preserved plans, editor, calendar, analytics |
| 79 | `plans/detail` | screen | live | Plan | — | plans/home | `js/programs/detail.js` | Plans tab — preserved plans, editor, calendar, analytics |
| 80 | `plans/editor` | screen | live | Edit plan | — | plans/home | `js/program_builder.js` | Plans tab — preserved plans, editor, calendar, analytics |
| 81 | `plans/calendar` | screen | live | Training calendar | — | plans/home | `js/programs/calendar.js` | Plans tab — preserved plans, editor, calendar, analytics |
| 82 | `history/activities` | screen | live | History | — | — | `js/activities.js` | History overlay — opened from Home week strip “View week”, Progress History link, recap or notification; Back returns to origin |
| 83 | `history/day` | sheet | live | Day | — | history/activities | `js/activities/calendar.js` | History overlay — opened from Home week strip “View week”, Progress History link, recap or notification; Back returns to origin |
| 84 | `history/detail` | screen | live | Activity | — | history/activities | `js/activities.js` | History overlay — opened from Home week strip “View week”, Progress History link, recap or notification; Back returns to origin |
| 85 | `history/edit` | sheet | live | Edit activity | — | history/detail | `js/workout/edit-saved.js` | History overlay — opened from Home week strip “View week”, Progress History link, recap or notification; Back returns to origin |
| 86 | `sheet/exercise-detail` | sheet | live | Exercise guide | — | — | `js/exercises/detail.js` | Owning production surface sheet — unchanged |
| 87 | `sheet/add-exercise` | sheet | live | Add exercise | — | train/cockpit | `js/workout/exercise-picker.js` | Owning production surface sheet — unchanged |
| 88 | `sheet/swap` | sheet | live | Swap exercise | — | train/cockpit | `js/workout/exercise-picker.js` | Owning production surface sheet — unchanged |
| 89 | `sheet/set` | sheet | live | Set options | — | train/cockpit | `js/workout/set-sheet.js` | Owning production surface sheet — unchanged |
| 90 | `sheet/effort` | sheet | live | Effort | — | train/cockpit | `js/workout/effort-picker.js` | Owning production surface sheet — unchanged |
| 91 | `sheet/rate-set` | sheet | live | Rate set | — | train/cockpit | `js/workout/rest-rating-ui.js` | Owning production surface sheet — unchanged |
| 92 | `sheet/exercise-options` | sheet | live | Exercise options | — | train/cockpit | `js/workout/exercise-options.js` | Owning production surface sheet — unchanged |
| 93 | `sheet/plate` | sheet | live | Plates | — | train/cockpit | `js/workout/plates.js` | Owning production surface sheet — unchanged |
| 94 | `sheet/weigh-in` | sheet | live | Weigh-in | — | — | `js/bodyweight-sheet.js` | Owning production surface sheet — unchanged |
| 95 | `sheet/measurements` | sheet | live | Measurements | — | — | `js/measurements-sheet.js` | Owning production surface sheet — unchanged |
| 96 | `sheet/photo` | sheet | live | Progress photo | — | progress/measures | `js/ui/photo-viewer.js` | Owning production surface sheet — unchanged |
| 97 | `sheet/customize` | sheet | live | Customize | — | — | `js/ui/customize-sheet.js` | Owning production surface sheet — unchanged |
| 98 | `sheet/move-day` | sheet | live | Move session | — | home | `js/home/move-day-sheet.js` | Owning production surface sheet — unchanged |
| 99 | `sheet/licenses` | sheet | live | Licences | — | settings/about | `js/settings/licenses-sheet.js` | Owning production surface sheet — unchanged |
| 100 | `sheet/records` | sheet | live | Records | — | — | `js/analytics/records-sheet.js` | Owning production surface sheet — unchanged |
| 101 | `sheet/progress-compare` | sheet | live | Compare periods | — | progress/hub | `js/analytics/compare-sheet.js` | Owning production surface sheet — unchanged |
| 102 | `sheet/all-lifts` | sheet | live | All lifts | — | — | `js/analytics/all-lifts-sheet.js` | Owning production surface sheet — unchanged |
| 103 | `sheet/lighter-week` | sheet | live | Lighter week | — | progress/hub | `js/analytics/views/view-lighter-week.js` | Owning production surface sheet — unchanged |
| 104 | `sheet/quick-start` | sheet | live | Quick start | — | train/landing | `js/train/train-landing.js` | Owning production surface sheet — unchanged |
| 105 | `sheet/finish` | sheet | live | Finish workout | — | train/cockpit | `js/workout.js` | Owning production surface sheet — unchanged |
| 106 | `sheet/program-workout-picker` | sheet | live | Choose workout | — | train/landing | `js/app.js` | Owning production surface sheet — unchanged |
| 107 | `sheet/create-plan` | sheet | live | New plan | — | plans/home | `js/programs/create-sheet.js` | Owning production surface sheet — unchanged |
| 108 | `sheet/plan-filters` | sheet | live | Plan filters | — | plans/browse | `js/programs/library.js` | Owning production surface sheet — unchanged |
| 109 | `sheet/library-filters` | sheet | live | Exercise filters | — | train/library | `js/exercises/view-library.js` | Owning production surface sheet — unchanged |
| 110 | `sheet/action-menu` | sheet | live | Actions | — | — | `js/ui/action-menu.js` | Owning production surface sheet — unchanged |
| 111 | `sheet/routine-folder` | sheet | live | Folder | — | plans/home | `js/app.js` | Owning production surface sheet — unchanged |
| 112 | `sheet/routine-category` | sheet | live | Category | — | plans/home | `js/app.js` | Owning production surface sheet — unchanged |
| 113 | `sheet/past-session` | sheet | live | Log past session | — | history/activities | `js/workout/backdated-session.js` | Owning production surface sheet — unchanged |
| 114 | `sheet/quick-run` | sheet | live | Run | running | — | `js/gps-tracker.js` | Owning production surface sheet — unchanged |
| 115 | `sheet/workout-settings` | sheet | live | Workout settings | — | train/cockpit | `js/app.js` | Owning production surface sheet — unchanged |
| 116 | `sheet/reset` | sheet | live | Reset data | — | settings/data.backup | `js/app.js` | Owning production surface sheet — unchanged |
| 117 | `sheet/fasting-detail` | sheet | live | Fast | fasting | — | `js/fasting.js` | Owning production surface sheet — unchanged |
| 118 | `sheet/run-logger` | sheet | live | Log run | running | train/cockpit | `js/run-logger.js` | Owning production surface sheet — unchanged |
| 119 | `sheet/fit-time` | sheet | live | Fit workout to time | — | train/cockpit | `js/workout/time-adaptation-sheet.js` | Owning production surface sheet — unchanged |
| 120 | `sheet/quick-builder` | sheet | live | Build a workout | — | train/landing | `js/workout/quick-builder-sheet.js` | Owning production surface sheet — unchanged |
| 121 | `sheet/return-break` | sheet | live | Return after a break | — | home | `js/workout/return-sheet.js` | Owning production surface sheet — unchanged |
| 122 | `sheet/schedule` | sheet | live | Schedule & missed sessions | — | home | `js/schedule/adaptive-sheet.js` | Owning production surface sheet — unchanged |
| 123 | `sheet/environment` | sheet | live | Gym & equipment | — | train/cockpit | `js/equipment/environment-sheet.js` | Owning production surface sheet — unchanged |
| 124 | `sheet/share-studio` | sheet | live | Share Studio | — | — | `js/share/studio.js` | Owning production surface sheet — unchanged |
| 125 | `sheet/session-recap` | sheet | live | Session recap | — | train/cockpit | `js/session-recap.js` | Owning production surface sheet — unchanged |
| 126 | `sheet/today-summary` | sheet | live | Today's session | — | home | `js/app.js` | Owning production surface sheet — unchanged |
| 127 | `sheet/rating` | sheet | live | Rate plan | — | plans/detail | `js/app.js` | Owning production surface sheet — unchanged |
| 128 | `sheet/compare` | sheet | live | Compare | — | plans/detail | `js/programs/compare-ui.js` | Owning production surface sheet — unchanged |
| 129 | `sheet/backup-export` | sheet | live | Create encrypted backup | — | settings/data.backup | `js/settings/backup-sheets.js` | Owning production surface sheet — unchanged |
| 130 | `sheet/backup-remote-setup` | sheet | live | Remote backup settings | — | settings/data.backup | `js/settings/backup-sheets.js` | Owning production surface sheet — unchanged |
| 131 | `sheet/backup-remote-history` | sheet | live | Remote backups | — | settings/data.backup | `js/settings/backup-sheets.js` | Owning production surface sheet — unchanged |
| 132 | `sheet/backup-contents` | sheet | live | Backup contents | — | settings/data.backup | `js/settings/backup-sheets.js` | Owning production surface sheet — unchanged |
| 133 | `sheet/storage-diagnostics` | sheet | live | Storage and recovery | — | settings/data.backup | `js/settings/backup-sheets.js` | Owning production surface sheet — unchanged |
| 134 | `sheet/volume-recovery` | sheet | live | Workout volume check | — | settings/data.backup | `js/workout/volume-recovery-ui.js` | Owning production surface sheet — unchanged |
| 135 | `sheet/volume-breakdown` | sheet | live | Volume breakdown | — | train/cockpit | `js/workout/volume-breakdown.js` | Owning production surface sheet — unchanged |
| 136 | `sheet/next-target-why` | sheet | live | Why this target | — | — | `js/progression/recommendation-ui.js` | Owning production surface sheet — unchanged |
| 137 | `sheet/progression-history` | sheet | live | Progression history | — | — | `js/progression/recommendation-ui.js` | Owning production surface sheet — unchanged |
| 138 | `sheet/progression-policy` | sheet | live | Progression rules | — | — | `js/progression/policy-ui.js` | Owning production surface sheet — unchanged |
| 139 | `sheet/training-max-manager` | sheet | live | Training maxes | — | — | `js/progression/training-max-ui.js` | Owning production surface sheet — unchanged |
| 140 | `sheet/set-plan-builder` | sheet | live | Set plan | — | plans/editor | `js/workout/set-plan-builder-ui.js` | Owning production surface sheet — unchanged |

## Feature location matrix (0.41.2 → 0.42 dashboard)

| Existing feature | Existing owner | 0.42 location | Preservation evidence |
| --- | --- | --- | --- |
| Today decision + plan context | `js/home/today-card.js`, `js/coaching/effective-day.js`, `js/brain/day-verdict.js` | Today hero + daily briefing sheet + Train link | Read-only composition; no second recommendation engine. |
| Readiness + recovery baselines | `js/analytics/readiness.js`, `recovery-baseline.js`, `recovery-overview-model.js`, `recovery-detail.js` | Today/Progress readiness ring, Why sheet, recovery details card, recovery Progress drill-downs | One score owner; missing/stale/conflicting inputs stay explicit. |
| Weekly overview + history selector | `js/home/week-strip.js`, `week-panel.js`, `views/view-home.js` | Today “Last 7 days” strip + Week screen day navigation/history | Day drill-down; no mutation; exact dates from canonical accounting. |
| Configurable performance indicators + Hybrid cards | `js/home/home-model.js`, `hybrid-dashboard.js`, `strength/pr-index.js`, `analytics/exercise-detail.js`, `activities/accounting.js` | Today configured indicator strip (load/lift/goal/running/conditioning/cycling/bodyweight/recovery/consistency/motorsport), optional balance/endurance cards | Preview composes canonical owners with no hardcoded bench/5K path; unavailable metrics stay honest; production mapping must preserve owners. |
| Progress hub + 9 bands + 24 screens | `js/analytics.js`, `progress-dashboard.js`, `progress-sections.js`, views | Progress tab: dynamic chart/range/metric switch, actual/estimated goals, readiness, Last 7 completed days, More drill-downs and nine expandable analytical modules with disclosures | Every meaningful metric has deeper exploration and canonical source disclosure; production routes retained for drill-down. |
| Ranges + previous-period comparison | `js/analytics/ranges.js`, `range-summary.js`, `period-comparison.js`, `balance.js` | Progress range switch + custom range dialog + footer comparison line | Same 7D/30D/3M/1Y/All/custom IDs and equal-length previous window. |
| History exact record | `js/activities.js`, `js/activities/model.js`, `calendar.js`, `activity-detail.js` | Week screen “Unified history” + Day/Activity sheets + Today recent activity | Canonical accounting rows once; filters/search preview; edit/delete/repeat/share stay in shipped History. |
| Activity recording (native/manual/FIT/Garmin/conditioning) | `js/activities/*`, `conditioning-timer.js`, `recording-*.js`, `js/health/garmin-*` | Activity contribution sheet; Week/Today modality chips; conditioning/motorsport drill-downs | All source types shown with units, provenance, missing evidence and duplicate flags. |
| Train landing + active logger + quick starts | `js/train/*`, `js/workout.js`, `js/gps-tracker.js`, `conditioning-timer.js` | Today CTA → preserved Train surface; preview sheet displays prescription only | No logger changes; quick starts/GPS/timers/routines/library intact. |
| Progress strength/records/goals/volume | `strength/*`, `analytics/strength-*`, `workout/exercise-history.js`, `volume-guide.js`, `muscle-load.js` | Progress actual/estimated Strength goals + goal sheet; Strength progression / Muscle exposure modules; Today muscle cards | Actual rep goals require observed working sets; e1RM never satisfies a rep goal; numeric `prGoals` preserve estimated semantics; no fabricated tonnage/muscle volume. |
| Running/conditioning/motorsport | `analytics/running-detail.js`, `endurance.js`, `best-efforts.js`, `metrics/hybrid-load.js`, canonical accounting sessions | Configurable Running chart/indicator, Progress analytical modules (range-filtered best efforts, conditioning/F45, motorsport/enduro) + More sheets | Walks/motorised excluded from human-powered pace/distance; conditioning HR zones filtered to conditioning sessions; unrated load unknown not zero; HR zones unavailable not zero. |
| Bodyweight/goals/body composition | `js/metrics/bodyweight.js`, `analytics/body-metrics.js`, `metrics/measurements.js`, existing Body/Measures views | Today/Progress bodyweight cards + sheet + Bodyweight & body composition analytical module; existing Body/Measures routes retained | Entered body fat only; no estimation or goal ETA; weight trend only; missing sites/weigh-ins disclosed. |
| Recovery screen + check-in + wellness | `analytics/views/view-recovery*.js`, `metrics/wellness.js` | Readiness panel, Why sheet, recovery More drill-down | No duplicate check-in UI; production check-in remains on Recovery screen. |
| Plans library, plan editor, calendar, analytics | `js/programs/*`, `program_builder.js` | Plans tab preserved; preview “Choose a plan” links to preserved surface notice | All plan destinations, revisions, schedule moves/skips, routines unchanged. |
| Garmin Connect + Health Connect | `js/health/*`, `js/garmin.js`, settings pages | Playback signals via merged `health-sources.js` reader; settings untouched | No averaging, source labels preserved, stale/conflict flagged; credentials/backups untouched. |
| Settings, appearance, data & backup, privacy | `js/settings/*`, `js/studio3/*`, `js/db.js` | Preview personalisation demonstrates real Studio 3 token/accent model; production Settings gear unchanged | No schema migration; preview writes nothing to device storage; sync remains future opt-in boundary only. |


## Phase A.1 navigation notes

- No destination register, action intent, route, sheet or production CSS/JS
  navigation file changed; 140 destinations remain the audited baseline.
- R7 removed concept prefixes from preview-intended labels (`Today / Week /
  Progress`) and added a persistent header **History** action so History access
  stays prominent even when optional Home cards are hidden; the four primary
  bottom destinations remain Home / Train / Progress / Plans.
- Week day/planned-row buttons and Progress module `<details>` summaries are
  preview-only review controls; production promotion must add any new controls
  to `js/navigation/destinations.js` in a separately reviewed change.
