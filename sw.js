// ==========================================
// SERVICE WORKER (sw.js)
// ------------------------------------------
// Offline strategy:
//  - REQUIRED_ASSETS are cached ATOMICALLY (cache.addAll). If any single one
//    fails to download, the whole install rejects and the PREVIOUS working
//    cache is kept — the user is never left on a half-updated app.
//  - OPTIONAL_ASSETS (icons, map marker sprites) are best-effort and never
//    block activation.
//  - On activate we VALIDATE that the new cache actually holds every required
//    asset before deleting older caches, so an interrupted install can't purge
//    the last good version (no mixed-version app).
//
// REQUIRED_ASSETS is generated from the real ES-module import graph by
// scripts/gen-precache.mjs and enforced in CI by scripts/check-precache.mjs
// (a node --test), so a newly-added, offline-reachable module can never again
// be silently omitted from the cache.
// ==========================================
const CACHE_NAME = 'openhybrid-v122-merge-had132a12595a';

// GENERATED — do not hand-edit. Run: node scripts/gen-precache.mjs
const REQUIRED_ASSETS = [
  "./",
  "./LICENSES/Apache-2.0.txt",
  "./NOTICE.md",
  "./css/adaptive.css",
  "./css/analytics.css",
  "./css/brand-consistency.css",
  "./css/connected-services.css",
  "./css/dashboard-next.css",
  "./css/dashboard-remediation.css",
  "./css/demo.css",
  "./css/home-train.css",
  "./css/hybrid-score.css",
  "./css/library.css",
  "./css/plans-studio.css",
  "./css/programs.css",
  "./css/progress.css",
  "./css/recovery.css",
  "./css/settings.css",
  "./css/share-studio.css",
  "./css/studio-2.css",
  "./css/studio3.css",
  "./css/styles.css",
  "./css/tokens.css",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-512.png",
  "./index.html",
  "./js/activities.js",
  "./js/activities/accounting.js",
  "./js/activities/activity-detail.js",
  "./js/activities/activity-physiology.js",
  "./js/activities/activity-share.js",
  "./js/activities/attachment-scope.js",
  "./js/activities/cadence.js",
  "./js/activities/calendar.js",
  "./js/activities/classification.js",
  "./js/activities/conditioning-draft.js",
  "./js/activities/conditioning-timer.js",
  "./js/activities/contribution-view.js",
  "./js/activities/garmin-ingest.js",
  "./js/activities/garmin-match.js",
  "./js/activities/import-dialog.js",
  "./js/activities/manual-activities.js",
  "./js/activities/manual-activity-sheet.js",
  "./js/activities/model.js",
  "./js/activities/mutations.js",
  "./js/activities/recording-metadata-sheet.js",
  "./js/activities/recording-reconcile.js",
  "./js/activities/recordings.js",
  "./js/activities/rename-dialog.js",
  "./js/activities/titles.js",
  "./js/analytics.js",
  "./js/analytics/all-lifts-sheet.js",
  "./js/analytics/anatomy.js",
  "./js/analytics/balance.js",
  "./js/analytics/best-efforts.js",
  "./js/analytics/block-deload.js",
  "./js/analytics/block-review.js",
  "./js/analytics/body-metrics.js",
  "./js/analytics/bodyweight-strength.js",
  "./js/analytics/calculations/load-calcs.js",
  "./js/analytics/calculations/math-utils.js",
  "./js/analytics/calculations/running-calcs.js",
  "./js/analytics/calculations/session-compare.js",
  "./js/analytics/calculations/strength-calcs.js",
  "./js/analytics/calculations/volume-landmarks.js",
  "./js/analytics/charts.js",
  "./js/analytics/charts/bar-chart.js",
  "./js/analytics/charts/chart-geometry.js",
  "./js/analytics/charts/chart-primitives.js",
  "./js/analytics/charts/fasting-charts.js",
  "./js/analytics/charts/interactive-chart.js",
  "./js/analytics/charts/strength-charts.js",
  "./js/analytics/comparability.js",
  "./js/analytics/compare-sheet.js",
  "./js/analytics/comparison.js",
  "./js/analytics/endurance.js",
  "./js/analytics/exercise-detail.js",
  "./js/analytics/exercises-summary.js",
  "./js/analytics/fasting-band.js",
  "./js/analytics/gym-performance.js",
  "./js/analytics/hybrid-balance.js",
  "./js/analytics/hybrid-load-view.js",
  "./js/analytics/insights/build-insights.js",
  "./js/analytics/insights/insight-engine.js",
  "./js/analytics/intensity-mix.js",
  "./js/analytics/lighter-week.js",
  "./js/analytics/logged-days.js",
  "./js/analytics/measurement-explorer.js",
  "./js/analytics/metric-tiers.js",
  "./js/analytics/muscle-load.js",
  "./js/analytics/muscles.js",
  "./js/analytics/navigation.js",
  "./js/analytics/percent.js",
  "./js/analytics/period-compare.js",
  "./js/analytics/period-comparison.js",
  "./js/analytics/period-totals.js",
  "./js/analytics/plan-progress.js",
  "./js/analytics/progress-dashboard.js",
  "./js/analytics/progress-landing.js",
  "./js/analytics/progress-overview.js",
  "./js/analytics/progress-sections.js",
  "./js/analytics/pulse.js",
  "./js/analytics/range-summary.js",
  "./js/analytics/ranges.js",
  "./js/analytics/readiness-band.js",
  "./js/analytics/readiness.js",
  "./js/analytics/records-sheet.js",
  "./js/analytics/recovery-baseline.js",
  "./js/analytics/recovery-detail.js",
  "./js/analytics/recovery-overview-model.js",
  "./js/analytics/recovery-performance.js",
  "./js/analytics/run-performance.js",
  "./js/analytics/running-detail.js",
  "./js/analytics/scoring/readiness-scoring.js",
  "./js/analytics/share-card.js",
  "./js/analytics/stall-list.js",
  "./js/analytics/strength-calendar.js",
  "./js/analytics/strength-detail.js",
  "./js/analytics/strength-volume-detail.js",
  "./js/analytics/training-calendar.js",
  "./js/analytics/utils.js",
  "./js/analytics/views/band-kit.js",
  "./js/analytics/views/metric-contract.js",
  "./js/analytics/views/screen-kit.js",
  "./js/analytics/views/view-balance.js",
  "./js/analytics/views/view-best-efforts.js",
  "./js/analytics/views/view-block-review.js",
  "./js/analytics/views/view-body.js",
  "./js/analytics/views/view-bodyweight.js",
  "./js/analytics/views/view-endurance.js",
  "./js/analytics/views/view-exercises.js",
  "./js/analytics/views/view-fasting-band.js",
  "./js/analytics/views/view-fasting.js",
  "./js/analytics/views/view-gym-performance.js",
  "./js/analytics/views/view-lighter-week.js",
  "./js/analytics/views/view-measures.js",
  "./js/analytics/views/view-monthly-report.js",
  "./js/analytics/views/view-muscle-load.js",
  "./js/analytics/views/view-muscles.js",
  "./js/analytics/views/view-progress-hub.js",
  "./js/analytics/views/view-progress-overview.js",
  "./js/analytics/views/view-progress.js",
  "./js/analytics/views/view-projections.js",
  "./js/analytics/views/view-pulse.js",
  "./js/analytics/views/view-readiness.js",
  "./js/analytics/views/view-recovery-metric.js",
  "./js/analytics/views/view-recovery-metrics.js",
  "./js/analytics/views/view-recovery-performance.js",
  "./js/analytics/views/view-recovery.js",
  "./js/analytics/views/view-reviews.js",
  "./js/analytics/views/view-run-performance.js",
  "./js/analytics/views/view-running-metric.js",
  "./js/analytics/views/view-running.js",
  "./js/analytics/views/view-set-effort.js",
  "./js/analytics/views/view-strength-entity.js",
  "./js/analytics/views/view-strength-metric.js",
  "./js/analytics/views/view-strength-volume.js",
  "./js/analytics/views/view-strength.js",
  "./js/analytics/views/view-training-load.js",
  "./js/analytics/views/view-weekly-review.js",
  "./js/analytics/views/view-weekly-volume.js",
  "./js/analytics/views/view-year-heatmap.js",
  "./js/analytics/views/view-year-review.js",
  "./js/analytics/volume-guide.js",
  "./js/analytics/week-chart-model.js",
  "./js/analytics/week-nav.js",
  "./js/analytics/weekly-aggregate.js",
  "./js/analytics/year-heatmap.js",
  "./js/app.js",
  "./js/appearance/backgrounds.js",
  "./js/athlete-profile.js",
  "./js/bodyweight-sheet.js",
  "./js/brain/briefing.js",
  "./js/brain/coach-evidence.js",
  "./js/brain/coach-memory.js",
  "./js/brain/coach-qa.js",
  "./js/brain/day-verdict.js",
  "./js/brain/hybrid-score/config.js",
  "./js/brain/hybrid-score/dials.js",
  "./js/brain/hybrid-score/history.js",
  "./js/brain/hybrid-score/hybrid-score.js",
  "./js/brain/hybrid-score/levels.js",
  "./js/brain/hybrid-score/pillars.js",
  "./js/brain/hybrid-score/project.js",
  "./js/brain/hybrid-score/share-card.js",
  "./js/brain/hybrid-score/ui.js",
  "./js/brain/load_models.js",
  "./js/brain/monthly-report.js",
  "./js/brain/morning-briefing.js",
  "./js/brain/pr-share.js",
  "./js/brain/predictions.js",
  "./js/brain/recommendations.js",
  "./js/brain/risk.js",
  "./js/brain/streak.js",
  "./js/brain/weekly-review.js",
  "./js/brain/year-review.js",
  "./js/build-info.js",
  "./js/coaching/effective-day.js",
  "./js/constants.js",
  "./js/dashboard/analytics-model.js",
  "./js/dashboard/athlete-model.js",
  "./js/dashboard/cache-keys.js",
  "./js/dashboard/dashboard-model.js",
  "./js/dashboard/layout-transfer.js",
  "./js/dashboard/period.js",
  "./js/dashboard/persistence-contract.js",
  "./js/dashboard/state.js",
  "./js/dashboard/strength-accounting.js",
  "./js/dashboard/strength-metrics.js",
  "./js/dashboard/strength-model.js",
  "./js/dashboard/view.js",
  "./js/dates.js",
  "./js/db.js",
  "./js/debug.js",
  "./js/demo/dataset.js",
  "./js/demo/isolation.js",
  "./js/demo/seed.js",
  "./js/demo/ui.js",
  "./js/dragdrop.js",
  "./js/engine.js",
  "./js/equipment-profiles.js",
  "./js/equipment/environment-sheet.js",
  "./js/equipment/environments.js",
  "./js/exercises/anatomy-model.js",
  "./js/exercises/anatomy-visual.js",
  "./js/exercises/catalog.js",
  "./js/exercises/custom-exercises.js",
  "./js/exercises/custom.js",
  "./js/exercises/detail.js",
  "./js/exercises/favourites.js",
  "./js/exercises/library-detail-model.js",
  "./js/exercises/library-model.js",
  "./js/exercises/load-classification.js",
  "./js/exercises/load-model.js",
  "./js/exercises/opengym-catalogue.js",
  "./js/exercises/pr-label.js",
  "./js/exercises/program-frequency.js",
  "./js/exercises/technique-core.js",
  "./js/exercises/technique-imported-safety.js",
  "./js/exercises/technique-imported.js",
  "./js/exercises/technique-legs.js",
  "./js/exercises/technique-pull.js",
  "./js/exercises/technique-push.js",
  "./js/exercises/technique.js",
  "./js/exercises/view-library-detail.js",
  "./js/exercises/view-library.js",
  "./js/experience-presets.js",
  "./js/fasting.js",
  "./js/fasting/fasting-achievements.js",
  "./js/fasting/fasting-actions.js",
  "./js/fasting/fasting-calcs.js",
  "./js/fasting/fasting-insights.js",
  "./js/fasting/fasting-nudge.js",
  "./js/fasting/fasting-ring.js",
  "./js/fit/fit-engine.js",
  "./js/garmin.js",
  "./js/gps-tracker.js",
  "./js/gps/active-run-display.js",
  "./js/gps/native-bridge.js",
  "./js/gps/route-quality.js",
  "./js/gps/run-notices.js",
  "./js/haptics.js",
  "./js/health/connected-diagnostics.js",
  "./js/health/connected-services-view.js",
  "./js/health/garmin-bridge.js",
  "./js/health/garmin-model.js",
  "./js/health/garmin-sync.js",
  "./js/health/health-bridge.js",
  "./js/health/health-fields.js",
  "./js/health/health-sources.js",
  "./js/home.js",
  "./js/home/body-heatmap.js",
  "./js/home/body-paths.js",
  "./js/home/bodyweight-card.js",
  "./js/home/dashboard-model.js",
  "./js/home/fasting-card.js",
  "./js/home/home-model.js",
  "./js/home/hybrid-dashboard.js",
  "./js/home/move-day-sheet.js",
  "./js/home/rest-pill.js",
  "./js/home/session-muscles.js",
  "./js/home/session-summary.js",
  "./js/home/strength-insight.js",
  "./js/home/today-card.js",
  "./js/home/view-home.js",
  "./js/home/week-panel.js",
  "./js/home/week-strip.js",
  "./js/home/week-view.js",
  "./js/map/map-preferences.js",
  "./js/map/route-map.js",
  "./js/map/route-model.js",
  "./js/measurements-sheet.js",
  "./js/metrics/bodyweight.js",
  "./js/metrics/hybrid-load.js",
  "./js/metrics/measurements.js",
  "./js/metrics/measures.js",
  "./js/metrics/metrics-load.js",
  "./js/metrics/metrics-running.js",
  "./js/metrics/metrics-strength.js",
  "./js/metrics/session-rpe.js",
  "./js/metrics/streak-calendar.js",
  "./js/metrics/training-load.js",
  "./js/metrics/weight-unit.js",
  "./js/metrics/wellness.js",
  "./js/modules.js",
  "./js/monitoring/report-error.js",
  "./js/navigation/destinations.js",
  "./js/navigation/history.js",
  "./js/notifications.js",
  "./js/notifications/budget.js",
  "./js/notifications/reminder-plan.js",
  "./js/onboarding.js",
  "./js/onboarding/draft.js",
  "./js/onboarding/preferences.js",
  "./js/onboarding/provisional-score.js",
  "./js/onboarding/starter-programs.js",
  "./js/photos/capture.js",
  "./js/photos/library.js",
  "./js/portability/auto-backup.js",
  "./js/portability/backup-archive.js",
  "./js/portability/backup-coverage.js",
  "./js/portability/backup-crypto.js",
  "./js/portability/backup-guard.js",
  "./js/portability/backup-retention.js",
  "./js/portability/backup-status.js",
  "./js/portability/csv-export.js",
  "./js/portability/export-sanitize.js",
  "./js/portability/export-service.js",
  "./js/portability/import-body-csv.js",
  "./js/portability/import-fit.js",
  "./js/portability/import-measurements-csv.js",
  "./js/portability/import-workout-csv.js",
  "./js/portability/legacy-backup-stream.js",
  "./js/portability/programme-exchange.js",
  "./js/portability/remote-backup.js",
  "./js/portability/restore-categories.js",
  "./js/portability/restore-handoff.js",
  "./js/portability/restore-preview.js",
  "./js/portability/restore-state-summary.js",
  "./js/portability/training-context-sheet.js",
  "./js/portability/training-context.js",
  "./js/portability/webdav.js",
  "./js/portability/zip.js",
  "./js/prescription/identity.js",
  "./js/prescription/index.js",
  "./js/prescription/legacy.js",
  "./js/prescription/model.js",
  "./js/prescription/resolve.js",
  "./js/prescription/snapshot.js",
  "./js/profile-stats.js",
  "./js/profile/sex-gate.js",
  "./js/profile/sex.js",
  "./js/program_builder.js",
  "./js/programs/activation.js",
  "./js/programs/active-plan-banner.js",
  "./js/programs/attribution.js",
  "./js/programs/browse-model.js",
  "./js/programs/calendar.js",
  "./js/programs/catalog.js",
  "./js/programs/catalog/fitness.js",
  "./js/programs/catalog/hybrid.js",
  "./js/programs/catalog/hypertrophy.js",
  "./js/programs/catalog/hyrox.js",
  "./js/programs/catalog/jt-shed.js",
  "./js/programs/catalog/running.js",
  "./js/programs/catalog/shed-pplul.js",
  "./js/programs/catalog/strength.js",
  "./js/programs/compare-ui.js",
  "./js/programs/compare.js",
  "./js/programs/copy-program.js",
  "./js/programs/copy-session-sheet.js",
  "./js/programs/copy-session.js",
  "./js/programs/create-sheet.js",
  "./js/programs/detail-fit.js",
  "./js/programs/detail.js",
  "./js/programs/editor-model.js",
  "./js/programs/editor/prescriptions.js",
  "./js/programs/exercise-row.js",
  "./js/programs/hybrid-plan.js",
  "./js/programs/jt-shed-model.js",
  "./js/programs/library.js",
  "./js/programs/opengym-plan.js",
  "./js/programs/overview.js",
  "./js/programs/phase.js",
  "./js/programs/plan-analytics.js",
  "./js/programs/plan-calendar.js",
  "./js/programs/plan-dates.js",
  "./js/programs/plan-link-row.js",
  "./js/programs/plan-paste-sheet.js",
  "./js/programs/plans-home-model.js",
  "./js/programs/plans-overview.js",
  "./js/programs/prescription-source.js",
  "./js/programs/program-export.js",
  "./js/programs/program-json.js",
  "./js/programs/program-progress.js",
  "./js/programs/progression-style.js",
  "./js/programs/progression.js",
  "./js/programs/recommendation-fit.js",
  "./js/programs/recommendations.js",
  "./js/programs/resolve.js",
  "./js/programs/schedule.js",
  "./js/programs/search.js",
  "./js/programs/shed-pplul-model.js",
  "./js/programs/studio-model.js",
  "./js/programs/timeline.js",
  "./js/programs/week-overrides.js",
  "./js/progression/anchor-matching.js",
  "./js/progression/canonical-plan.js",
  "./js/progression/effort.js",
  "./js/progression/equipment-bodyweight.js",
  "./js/progression/equipment-context.js",
  "./js/progression/evaluate.js",
  "./js/progression/evidence.js",
  "./js/progression/plan-adapter.js",
  "./js/progression/policy-ui.js",
  "./js/progression/policy.js",
  "./js/progression/recommendation-ui.js",
  "./js/progression/recommendation.js",
  "./js/progression/rounding.js",
  "./js/progression/service.js",
  "./js/progression/state-adapter.js",
  "./js/progression/training-max-store.js",
  "./js/progression/training-max-ui.js",
  "./js/progression/training-max.js",
  "./js/routines/model.js",
  "./js/routines/routine-json.js",
  "./js/routines/store.js",
  "./js/run-logger.js",
  "./js/schedule/adaptive-sheet.js",
  "./js/schedule/adaptive.js",
  "./js/schedule/week.js",
  "./js/schema.js",
  "./js/session-recap.js",
  "./js/set-plan/set-plan-authoring.js",
  "./js/set-plan/set-plan-expansion.js",
  "./js/set-plan/set-plan-fields.js",
  "./js/set-utils.js",
  "./js/settings.js",
  "./js/settings/backup-password-sheet.js",
  "./js/settings/backup-sheets.js",
  "./js/settings/categories.js",
  "./js/settings/components.js",
  "./js/settings/import-sheet.js",
  "./js/settings/licenses-sheet.js",
  "./js/settings/nav.js",
  "./js/settings/numeric.js",
  "./js/settings/registry.js",
  "./js/settings/render.js",
  "./js/settings/rest-presets.js",
  "./js/settings/route.js",
  "./js/settings/search.js",
  "./js/settings/store.js",
  "./js/settings/summaries.js",
  "./js/share/body-map.js",
  "./js/share/share-caption.js",
  "./js/share/studio-model.js",
  "./js/share/studio-prefs.js",
  "./js/share/studio-render.js",
  "./js/share/studio.js",
  "./js/share/workout-share.js",
  "./js/state.js",
  "./js/state/activation-identity.js",
  "./js/state/activity-stream-portability.js",
  "./js/state/corrupt-state.js",
  "./js/state/import-export.js",
  "./js/state/import-merge.js",
  "./js/state/import-route-safety.js",
  "./js/state/import-safety.js",
  "./js/state/import-validate.js",
  "./js/state/lift-id.js",
  "./js/state/migration-recovery-ui.js",
  "./js/state/migrations.js",
  "./js/state/mirror.js",
  "./js/state/recovery-gate.js",
  "./js/state/route-identity.js",
  "./js/state/route-portability.js",
  "./js/state/run-sessions.js",
  "./js/state/split-storage.js",
  "./js/strength/duration.js",
  "./js/strength/e1rm-formula.js",
  "./js/strength/e1rm.js",
  "./js/strength/pr-index.js",
  "./js/strength/pr-labels.js",
  "./js/strength/records.js",
  "./js/strength/set-records.js",
  "./js/studio3/appearance-page.js",
  "./js/studio3/art.js",
  "./js/studio3/backgrounds-page.js",
  "./js/studio3/runtime.js",
  "./js/support.js",
  "./js/sw-reload.js",
  "./js/templates.js",
  "./js/theme.js",
  "./js/theme/tokens.js",
  "./js/theme/tokens.studio3.js",
  "./js/timers.js",
  "./js/toast.js",
  "./js/train/train-landing.js",
  "./js/train/view-train-landing.js",
  "./js/ui/action-menu.js",
  "./js/ui/celebration.js",
  "./js/ui/clipboard.js",
  "./js/ui/confirm-modal.js",
  "./js/ui/customize-sheet.js",
  "./js/ui/customize.js",
  "./js/ui/feature-sheet.js",
  "./js/ui/icons.js",
  "./js/ui/leaflet-loader.js",
  "./js/ui/modal-stack.js",
  "./js/ui/motion.js",
  "./js/ui/photo-viewer.js",
  "./js/ui/render.js",
  "./js/ui/sortable.js",
  "./js/ui/text-size.js",
  "./js/ui/undo-bar.js",
  "./js/ui/visible-viewport.js",
  "./js/util.js",
  "./js/util/bridge-callback-id.js",
  "./js/util/secure-id.js",
  "./js/vendor/fit-parser.js",
  "./js/vendor/leaflet/leaflet.css",
  "./js/vendor/leaflet/leaflet.js",
  "./js/workout-map.js",
  "./js/workout-order.js",
  "./js/workout.js",
  "./js/workout/adaptive-progression.js",
  "./js/workout/backdated-session.js",
  "./js/workout/canonical-set-view.js",
  "./js/workout/canonical-volume.js",
  "./js/workout/change-retention.js",
  "./js/workout/clear-log.js",
  "./js/workout/completion-policy.js",
  "./js/workout/context.js",
  "./js/workout/convention-summary.js",
  "./js/workout/delete-day.js",
  "./js/workout/drop-set.js",
  "./js/workout/edit-saved.js",
  "./js/workout/effort-cell.js",
  "./js/workout/effort-picker.js",
  "./js/workout/effort.js",
  "./js/workout/exercise-config.js",
  "./js/workout/exercise-focus.js",
  "./js/workout/exercise-history.js",
  "./js/workout/exercise-options.js",
  "./js/workout/exercise-picker.js",
  "./js/workout/exercise-prefs.js",
  "./js/workout/exercise-progression.js",
  "./js/workout/exercise-setups.js",
  "./js/workout/finish-retention-ui.js",
  "./js/workout/finish-review.js",
  "./js/workout/independent-sides.js",
  "./js/workout/keep-awake.js",
  "./js/workout/lifecycle.js",
  "./js/workout/load-basis.js",
  "./js/workout/load-mode.js",
  "./js/workout/one-off-session.js",
  "./js/workout/planned-session.js",
  "./js/workout/plate-hint-dom.js",
  "./js/workout/plate-sheet-model.js",
  "./js/workout/plate-sheet.js",
  "./js/workout/plates.js",
  "./js/workout/presentation.js",
  "./js/workout/previous-values.js",
  "./js/workout/program-session-picker.js",
  "./js/workout/quick-builder-sheet.js",
  "./js/workout/quick-builder.js",
  "./js/workout/recovery-context.js",
  "./js/workout/reference-link.js",
  "./js/workout/rest-context.js",
  "./js/workout/rest-duration.js",
  "./js/workout/rest-rating-ui.js",
  "./js/workout/rest-rating.js",
  "./js/workout/return-sheet.js",
  "./js/workout/return-to-training.js",
  "./js/workout/run-logging.js",
  "./js/workout/run-type.js",
  "./js/workout/run-units.js",
  "./js/workout/session-comparison.js",
  "./js/workout/session-duration.js",
  "./js/workout/session-identity.js",
  "./js/workout/session-outline.js",
  "./js/workout/session-preview.js",
  "./js/workout/session-progress.js",
  "./js/workout/session-review.js",
  "./js/workout/session-runtime.js",
  "./js/workout/session-status.js",
  "./js/workout/set-calculator.js",
  "./js/workout/set-conventions.js",
  "./js/workout/set-entry.js",
  "./js/workout/set-facts.js",
  "./js/workout/set-mutations.js",
  "./js/workout/set-plan-builder-ui.js",
  "./js/workout/set-plan.js",
  "./js/workout/set-shape.js",
  "./js/workout/set-sheet.js",
  "./js/workout/setup-id.js",
  "./js/workout/substitution-engine.js",
  "./js/workout/substitutions.js",
  "./js/workout/superset.js",
  "./js/workout/swipe-row.js",
  "./js/workout/target-why.js",
  "./js/workout/time-adaptation-sheet.js",
  "./js/workout/time-adaptation.js",
  "./js/workout/units.js",
  "./js/workout/volume-accounting.js",
  "./js/workout/volume-breakdown.js",
  "./js/workout/volume-explanation.js",
  "./js/workout/volume-recovery-transaction.js",
  "./js/workout/volume-recovery-ui.js",
  "./js/workout/volume-recovery.js",
  "./js/workout/warmup-ramp.js",
  "./js/workout/weight-choices.js",
  "./manifest.json",
];

const OPTIONAL_ASSETS = [
  "./icon-512.png",
  "./js/vendor/leaflet/images/marker-icon.png",
  "./js/vendor/leaflet/images/marker-icon-2x.png",
  "./js/vendor/leaflet/images/marker-shadow.png",
  "./js/vendor/leaflet/images/layers.png",
  "./js/vendor/leaflet/images/layers-2x.png",
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // A failed install can leave a PARTIAL cache under the new name. The next
    // update of the same release otherwise sees that cache, assumes the release
    // is installed, and never retries — the installed-PWA upgrade flake. Only
    // delete a cache we positively know was incomplete. If inspection itself
    // fails, keep it: deleting the active same-name cache is worse than keeping
    // one that a later successful addAll repairs.
    let wasComplete = true;
    try {
      wasComplete = await cacheIsComplete(cache);
    } catch {
      // Fail conservatively: an uninspectable cache is not proof of a partial
      // install, and it may be the cache currently serving the athlete.
    }
    try {
      // Atomic — rejects (and aborts the install, keeping the old cache) if any
      // required asset can't be fetched.
      await cache.addAll(REQUIRED_ASSETS);
    } catch (error) {
      if (!wasComplete) await caches.delete(CACHE_NAME).catch(() => {});
      throw error;
    }
    // Optional assets: best-effort, never block activation.
    await Promise.allSettled(
      OPTIONAL_ASSETS.map((a) =>
        cache.add(a).catch((err) =>
          console.warn('[SW] optional asset skipped:', typeof a === 'string' ? a : a.url, err)
        )
      )
    );
    // Only take over fast once the required set is guaranteed present.
    await self.skipWaiting();
  })());
});

// Confirm the freshly-installed cache holds every required asset before we trust
// it enough to delete the previous one.
async function cacheIsComplete(cache) {
  for (const asset of REQUIRED_ASSETS) {
    const hit = await cache.match(asset);
    if (!hit) return false;
  }
  return true;
}

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    if (await cacheIsComplete(cache)) {
      // Safe to purge older versions — the replacement is complete + validated.
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)));
    } else {
      console.warn('[SW] new cache incomplete — keeping previous cache(s) to avoid a mixed-version app');
    }
    await self.clients.claim();
  })());
});

// Runtime caching bounds. The precache is fixed and validated; anything else
// fetched at runtime (a map marker, a re-fetched module) used to grow the cache
// forever, and every `?v=` variant was a new key. Runtime entries are capped and
// query-string URLs are not stored, so storage cannot creep without limit.
const MAX_RUNTIME_CACHE_ENTRIES = 100;
const NETWORK_TIMEOUT_MS = 4000;

let _precachePaths = null;
function precachePaths() {
  if (!_precachePaths) {
    _precachePaths = new Set(REQUIRED_ASSETS.map((asset) => new URL(asset, self.location).pathname));
  }
  return _precachePaths;
}

/** Fetch with a deadline, so a stalled connection cannot block app start. */
async function fetchWithTimeout(request) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NETWORK_TIMEOUT_MS);
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Keep only the newest runtime entries; precached assets are never pruned. */
async function pruneRuntimeCache(cache) {
  const fixed = precachePaths();
  const keys = await cache.keys();
  const runtime = keys.filter((request) => !fixed.has(new URL(request.url).pathname));
  if (runtime.length <= MAX_RUNTIME_CACHE_ENTRIES) return;
  for (const request of runtime.slice(0, runtime.length - MAX_RUNTIME_CACHE_ENTRIES)) {
    await cache.delete(request);
  }
}

// JS delivery is split by ownership, not by guesswork:
//  - A module in the versioned precache is immutable for that release. Serve it
//    from the SAME cache as the shell/CSS, so a document can never mix releases.
//    Fetching it network-first let a newer deploy's module run beside the
//    cached shell, and a network-first attempt inside the worker also aborted
//    the renderer's module fetch on some offline launches, leaving the cached
//    shell unhydrated.
//  - A module outside the precache (runtime-only) keeps network-first, with the
//    runtime cache as its offline fallback.
// Updates are unaffected: any asset edit changes the content hash in CACHE_NAME,
// so sw.js bytes change, the new worker installs atomically, claims the client
// and js/sw-reload.js reloads it onto the new release.
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  // Clean shareable demo URL: serve the cached application shell at /demo,
  // online or offline, without needing a separate document or asset path.
  if (event.request.mode === 'navigate' && url.pathname.replace(/\/+$/, '') === '/demo') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      // Prefer the canonical root entry: on Cloudflare `/index.html` 307s to
      // `/`, so the cached index alias is a redirected Response that Chromium
      // refuses to replay for a navigation. Returning it made /demo reloads
      // fail with net::ERR_FAILED online and offline. The root entry is a
      // normal 200 Response; only fall back to rebuilding the alias body.
      const rootShell = await cache.match('./');
      if (rootShell && !rootShell.redirected) return rootShell;
      const aliasShell = await cache.match('./index.html');
      if (aliasShell && !aliasShell.redirected) return aliasShell;
      const source = rootShell || aliasShell;
      if (source) {
        const headers = new Headers(source.headers);
        headers.delete('content-encoding');
        headers.delete('content-length');
        headers.delete('etag');
        headers.set('content-type', headers.get('content-type') || 'text/html; charset=utf-8');
        return new Response(await source.arrayBuffer(), { status: 200, statusText: 'OK', headers });
      }
      return fetchWithTimeout(event.request);
    })());
    return;
  }
  const isJSModule = url.pathname.startsWith('/js/') || url.pathname.endsWith('.js');
  const isVersionedModule = isJSModule && !url.search && precachePaths().has(url.pathname);

  if (isVersionedModule) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(event.request);
      if (!cached) {
        // The install validates the whole required set before activating, so a
        // missing entry means a damaged cache: prefer the network over failing.
        return fetchWithTimeout(event.request);
      }
      // Copy the immutable cached module into a fresh Response before handing
      // it to the renderer. Chromium 159 intermittently aborted cache-backed
      // ES-module responses on repeated offline launches; an independent body
      // removes that race without changing what is cached or served.
      const body = await cached.arrayBuffer();
      const headers = new Headers();
      const contentType = cached.headers.get('content-type');
      if (contentType) headers.set('content-type', contentType);
      return new Response(body, {
        status: cached.status,
        statusText: cached.statusText,
        headers,
      });
    })());
    return;
  }

  if (isJSModule) {
    event.respondWith(
      fetchWithTimeout(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        })
        .catch(() =>
          caches.match(event.request).then((cached) => {
            if (cached) return cached;
            throw new Error('[SW] Offline and not in cache: ' + event.request.url);
          })
        )
    );
  } else {
    // Cache-first for everything else (HTML, CSS, icons, fonts, approved assets).
    event.respondWith(
      caches.match(event.request).then((cachedResponse) => {
        // Cloudflare canonicalizes index.html to the directory root.
        // cache.addAll() follows that redirect, but Chromium rejects replaying
        // its redirected Response to a navigation (redirect mode: manual).
        // Repair only that cached redirect. Hosts serving index.html directly
        // (including local/packaged asset hosts) retain their original path.
        if (event.request.mode === 'navigate' && cachedResponse?.redirected) {
          const legacy = new URL('./index.html', self.location.href);
          const canonical = new URL('./', self.location.href);
          const destination = new URL(cachedResponse.url);
          if (url.origin === legacy.origin && url.pathname === legacy.pathname
              && destination.origin === canonical.origin && destination.pathname === canonical.pathname) {
            canonical.search = url.search;
            return Response.redirect(canonical.href, 302);
          }
        }
        const fetchPromise = fetchWithTimeout(event.request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic'
            && !new URL(event.request.url).search) {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then(async (cache) => {
              await cache.put(event.request, responseToCache);
              await pruneRuntimeCache(cache);
            });
          }
          return networkResponse;
        }).catch((err) => {
          console.log('[Service Worker] Network request failed, relying on cache.', err);
        });
        return cachedResponse || fetchPromise;
      })
    );
  }
});
