// @ts-check
// =============================================================================
// OpenHybrid 0.42 Phase B.1 — capability evidence coverage map
// -----------------------------------------------------------------------------
// Real-executable evidence for every A.3 Critical capability and every new
// Phase B capability. Each evidence entry names a shipped browser check or Node
// test that exercises the capability's production owner. Paths are validated by
// scripts/athlete-dashboard-042-b1-capability-register.mjs and the accompanying
// Node test; listing inventory or source ownership alone never counts.
// =============================================================================

/** @typedef {{ kind:'browser'|'node', mode:'next'|'classic'|'headless', path:string, assertion:string }} Evidence */

const B = (mode, path, assertion) => /** @type {Evidence} */ ({ kind: 'browser', mode, path, assertion });
const N = (path, assertion) => /** @type {Evidence} */ ({ kind: 'node', mode: 'headless', path, assertion });
const NEXT = (path, assertion) => B('next', path, assertion);
const NW = (assertion) => NEXT('scripts/athlete-dashboard-042-b1-new-dashboard-workflows.mjs', assertion);
const BR = (assertion) => NEXT('scripts/athlete-dashboard-042-b1-regression-browser-check.mjs', assertion);
const PB = (assertion) => NEXT('scripts/athlete-dashboard-042-production-browser-check.mjs', assertion);
const CLASSIC = (path, assertion) => B('classic', path, assertion);

const B1_STRENGTH = 'tests/athlete_dashboard_b1_strength_integrity.test.js';
const B1_PERSIST = 'tests/athlete_dashboard_b1_persistence.test.js';
const B1_CACHE = 'tests/athlete_dashboard_b1_performance_cache.test.js';
const B1_INTRO = 'tests/athlete_dashboard_b1_default_intro.test.js';

const groups = [
  {
    ids: [
      'dest:history/activities', 'dest:history/detail', 'dest:history/edit',
      'intent:delete-activity', 'intent:save-edit-saved', 'intent:change-activity-type',
      'intent:undo-activity-delete', 'intent:edit-recording-details',
    ],
    evidence: [
      NW('next History overlay opens; saved workout edit persists; manual run delete + Undo restores state'),
      CLASSIC('scripts/activity-history-browser-check.mjs', 'History detail, contextual actions, change type, delete + Undo and stream retention'),
      CLASSIC('scripts/edit-saved-browser-check.mjs', 'saved workout edit, cancel-lossless and recap persistence'),
      CLASSIC('scripts/training-integrity-browser-check.mjs', 'in-place imported activity recording details edit'),
    ],
  },
  {
    ids: [
      'dest:train/landing', 'dest:train/cockpit', 'dest:sheet/finish',
      'intent:confirm-add-exercise', 'intent:confirm-add-selected',
      'intent:discard-finish-workout', 'intent:remove-from-superset', 'intent:el-remove-selected',
    ],
    evidence: [
      NW('next Today starts planned workout, logs a set, finishes, and active resume discard offers Undo'),
      CLASSIC('scripts/logger-release-browser-check.mjs', 'structured/ordinary logging, picker add-selected, finish volume explanation'),
      CLASSIC('scripts/finish-review-browser-check.mjs', 'finish review and reversible discard undo'),
      CLASSIC('scripts/superset-browser-check.mjs', 'superset link/remove members preserve completion'),
      CLASSIC('scripts/exercise-picker-browser-check.mjs', 'single and multi exercise add flows'),
      CLASSIC('scripts/train-landing-browser-check.mjs', 'Train landing start/continue/resume surface'),
      PB('active-workout scenario resumes from Today without data loss'),
    ],
  },
  {
    ids: [
      'intent:set-sheet-remove', 'intent:append-drop-set', 'intent:append-set',
      'intent:append-warmup-set', 'intent:remove-set', 'intent:reset-rest-override',
      'intent:reset-rest-overrides', 'intent:set-sheet-weight', 'intent:rest-preset',
      'intent:set-sheet-band', 'intent:set-sheet-basis', 'intent:set-sheet-custom-rest',
      'intent:set-sheet-duplicate', 'intent:set-sheet-insert-above', 'intent:set-sheet-insert-below',
      'intent:set-sheet-load', 'intent:set-sheet-mode', 'intent:set-sheet-note',
      'intent:set-sheet-rest', 'intent:set-sheet-sides', 'intent:set-sheet-tempo',
      'intent:set-sheet-type', 'intent:swap-confirm-custom',
    ],
    evidence: [
      NW('next cockpit warm-up/drop rows, custom set sheet type/rest and remove persist'),
      CLASSIC('scripts/set-row-browser-check.mjs', 'set-sheet mode, note, custom rest, weight choices and row/sheet matrix'),
      CLASSIC('scripts/m3-logging-portability-browser-check.mjs', 'set-sheet duplicate, insert, tempo, note and remove-set'),
      CLASSIC('scripts/phase2-experience-browser-check.mjs', 'independent sides, weight choices and side-specific sets'),
      CLASSIC('scripts/ux-active-workout-browser-check.mjs', 'row numbering, warm-up/drop eligibility and set type flows'),
      CLASSIC('scripts/logger-release-browser-check.mjs', 'ordinary/drop rows and finish accounting'),
      CLASSIC('scripts/c1-performed-identity-browser-check.mjs', 'custom swap confirmation and performed identity'),
      N('tests/workout_logging.test.js', 'append warm-up/drop/custom rows, set load/band modes, rest override and remove-set rollback'),
      N('tests/m3_set_actions.test.js', 'duplicate/insert rows, tempo validation and rest override owner'),
      N('tests/rest_presets.test.js', 'named/custom rest presets'),
      N('tests/wlc_swipe_delete.test.js', 'row delete/Undo gesture path'),
    ],
  },
  {
    ids: [
      'dest:settings/data-storage', 'dest:settings/data.backup', 'dest:sheet/reset', 'intent:import-photos',
      'dest:sheet/backup-export', 'dest:sheet/backup-remote-setup',
      'dest:sheet/backup-remote-history', 'dest:sheet/backup-contents',
      'intent:export-data', 'intent:import-data', 'intent:import-external-csv',
      'intent:import-fit-files', 'intent:restore-import-backup',
      'intent:download-import-backup', 'intent:auto-backup-disable', 'intent:auto-backup-folder',
      'intent:auto-backup-now', 'intent:remote-backup-now', 'intent:remote-backup-retry',
      'intent:remote-backup-disconnect', 'intent:export-compact-data',
      'intent:export-bodyweight-csv', 'intent:export-csv', 'intent:export-measurements-csv',
      'intent:export-photos', 'intent:export-program-json', 'intent:export-routine-json',
      'intent:import-plan-json', 'intent:import-routine-json', 'intent:export-context',
      'intent:export-example', 'intent:export-schema', 'intent:export-training-context',
      'intent:download-connected-diagnostics', 'intent:ob-import-backup',
    ],
    evidence: [
      NW('next Settings Data & backup exports, previews and merges sample backup while preserving next preference'),
      CLASSIC('scripts/backup-import-browser-check.mjs', 'real import preview/merge/replace confirmation, snapshot, restore backup and corrupt refusal'),
      CLASSIC('scripts/backup-resilience-browser-check.mjs', 'encrypted/compact export, encrypted restore preview and WebDAV setup/upload/history'),
      CLASSIC('scripts/m1-data-safety-browser-check.mjs', 'OHB export/restore/cancel/corruption/snapshot and split storage'),
      CLASSIC('scripts/m1-split-storage-browser-check.mjs', 'split storage, reset and backup flows'),
      CLASSIC('scripts/plans-json-browser-check.mjs', 'plan JSON import through real file input'),
      CLASSIC('scripts/m3-logging-portability-browser-check.mjs', 'routine JSON import/export, training-context export/schema/example'),
      CLASSIC('scripts/connected-services-browser-check.mjs', 'sanitized diagnostics export with credentials/values excluded'),
      CLASSIC('scripts/onboarding-restore-browser-check.mjs', 'onboarding backup restore flow'),
      CLASSIC('scripts/settings-nav-browser-check.mjs', 'Data page export/import/context/CSV controls present and wired'),
      N('tests/backup_archive.test.js', 'OHB archive round-trip, section bounds, cancellation and tamper rejection'),
      N('tests/backup_crypto.test.js', 'encrypted/compact export and wrong-password rejection'),
      N('tests/backup_webdav.test.js', 'WebDAV validation, upload/list/retention and auth/traversal failure handling'),
      N('tests/remote_backup.test.js', 'remote backup capture, retry/disconnect, pending upload and data-loss guard'),
      N('tests/auto_backup.test.js', 'folder setup/disable, complete route coverage, daily/weekly writes and recovery gate'),
      N('tests/export_service.test.js', 'native/download save outcomes, cancel/failure honesty and photo archive sink'),
      N('tests/csv_export.test.js', 'CSV bodyweight/measurements/exercise exports and formula neutralising'),
      N('tests/connected_services.test.js', 'sanitized diagnostics excludes credentials, values, titles, ids and raw payloads'),
      N('tests/import_roundtrip.test.js', 'merge/export round-trip preserves data'),
      N('tests/import_safety.test.js', 'malformed/hostile import validation and safety'),
      N('tests/import_validate.test.js', 'import validation and quarantine reporting'),
      N('tests/plans_3_models.test.js', 'plan JSON round-trip with additive fields'),
      N('tests/program_export.test.js', 'program JSON export contract'),
      N('tests/routines_model.test.js', 'routine export/import round-trip and validation'),
      N(B1_PERSIST, 'B1 persistence contract: additive fields, fail-closed restore, rollback, split storage and mirror'),
    ],
  },
  {
    ids: [
      'dest:settings/connections.integrations', 'dest:settings/connections.diagnostics',
      'dest:settings/connections.garmin', 'dest:settings/connections.health-connect',
      'dest:settings/connections.matching', 'intent:garmin-disconnect',
      'intent:garmin-delete-health-data', 'intent:hc-delete-data', 'intent:hc-sync-now',
      'intent:hc-toggle-connect', 'intent:garmin-connect', 'intent:garmin-sync-now',
      'intent:garmin-import-history', 'intent:garmin-review-restore',
      'intent:garmin-restore-ignored',
    ],
    evidence: [
      NW('next Settings Connected services opens integration and provider destinations'),
      CLASSIC('scripts/connected-services-browser-check.mjs', 'provider detail pages, sync, source priority, diagnostics export and field controls'),
      N('tests/connected_services.test.js', 'diagnostics/provider detail rendering, separated delete/disconnect controls and matching actions'),
      N('tests/health_bridge.test.js', 'Health Connect field writes, revocation disconnect, errors and settings projection'),
      N('tests/garmin_provider.test.js', 'Garmin sync/apply health data, failure state, credential sanitisation and imported data deletion'),
      N('tests/garmin_ingest.test.js', 'activity ingest/matching, review ignore/restore and source-deletion preservation'),
      N('tests/garmin_match.test.js', 'review link/separate/ignore/restore permutations never delete or fabricate history'),
      N('tests/garmin_sync.test.js', 'automatic sync triggers/backoff, staged handoff and freshness states'),
    ],
  },
  {
    ids: [
      'dest:plans/detail', 'dest:plans/editor', 'intent:delete-program',
      'intent:b-prog-style-reset', 'intent:b-remove-lift', 'intent:compare-reset',
      'intent:confirm-week-advance', 'intent:edit-active-program', 'intent:restore-program',
      'intent:b-apply-routine', 'intent:b-restore-revision', 'intent:plans-calendar-remove-copy',
      'intent:plans-calendar-edit-copy', 'intent:b-day-reset-override', 'intent:b-week-layout-reset',
    ],
    evidence: [
      NW('next Plans opens active plan detail, editor and persists an added exercise'),
      CLASSIC('scripts/plans-studio-browser-check.mjs', 'plans library/detail, compare-reset, routine apply and builder save-failure recovery'),
      CLASSIC('scripts/program-editor-browser-check.mjs', 'program editor add/remove/validation/reorder and save states'),
      CLASSIC('scripts/personalised-training-browser-check.mjs', 'program style reset and per-exercise inheritance'),
      CLASSIC('scripts/plans-3-browser-check.mjs', 'calendar copy edit/remove, week layout reset, week override reset and revision history'),
      CLASSIC('scripts/plans-active-banner-browser-check.mjs', 'active plan detail/edit entry and banner state'),
      CLASSIC('scripts/plans-archive-browser-check.mjs', 'archived plan restore'),
      CLASSIC('scripts/active-program-edit-browser-check.mjs', 'active personal plan edit propagates and persists'),
      CLASSIC('scripts/rest-timer-browser-check.mjs', 'week-advance confirmation flow'),
      N('tests/plan_archive.test.js', 'delete fresh/archive trained/restore program semantics with history preservation'),
      N('tests/plans_3_models.test.js', 'plan revisions restore content without touching logged training and calendar copy semantics'),
      N('tests/program_editor.test.js', 'editor validation, deep copy, draft restore and active reconciliation'),
      N('tests/program_editor_sync.test.js', 'remove/replace/add/reorder day sync'),
      N('tests/program_activation.test.js', 'activation preflight, confirm, cancel, in-progress protection and rollback'),
      N('tests/program_isolation.test.js', 'program switch isolation and history retention'),
      N('tests/customize_program.test.js', 'customization fork/duplicate/delete-primary determinism'),
    ],
  },
  {
    ids: [
      'intent:delete-routine', 'intent:delete-routine-folder', 'intent:edit-routine-note',
    ],
    evidence: [
      CLASSIC('scripts/routines-browser-check.mjs', 'routine/folder create/edit/delete, folder grouping and notes'),
      N('tests/routines_model.test.js', 'routine and folder deletion, Undo/order preservation, note round-trip and limits'),
      N('tests/routine_note.test.js', 'routine note precedence and live update'),
    ],
  },
  {
    ids: [
      'intent:delete-bw-row', 'intent:edit-bw-row',
      'intent:delete-ms-row', 'intent:edit-ms-row', 'intent:measures-delete',
      'intent:ms-sheet-photo-remove', 'intent:delete-photo',
      'intent:pick-avatar',
    ],
    evidence: [
      CLASSIC('scripts/bodyweight-browser-check.mjs', 'bodyweight add/edit/delete, goal editor, graph and strength context'),
      CLASSIC('scripts/c2-observation-browser-check.mjs', 'dated weigh-in edit/delete and observation ownership'),
      CLASSIC('scripts/measures-browser-check.mjs', 'measures add/edit/delete with photo staging, cancel and restore'),
      CLASSIC('scripts/photo-browser-check.mjs', 'photo add through real input, viewer, delete and focus/44px matrix'),
      N('tests/measures_model.test.js', 'measurement save/delete/photo removal and transactional failure preservation'),
      N('tests/measures_view.test.js', 'measures controls expose labeled delete/photo actions'),
      N('tests/measurements_sheet.test.js', 'measurement sheet save/clear/edit validation'),
      N('tests/photos_library.test.js', 'photo add/replace/delete blob and metadata round-trip'),
      N('tests/progress_dispatch.test.js', 'progress delete-photo and measures-delete action routing'),
      N('tests/bodyweight_trend.test.js', 'bodyweight goal corridor and canonical kilograms'),
      N('tests/bodyweight_chart.test.js', 'goal line rendering'),
      N('tests/settings_wiring.test.js', 'avatar picker control has a real handler'),
      N('tests/settings_3_regression.test.js', 'profile avatar setting rendering and validation'),
    ],
  },
  {
    ids: [
      'intent:equipment-profile-delete', 'intent:equipment-plates-reset',
      'intent:remove-machine-stack',
    ],
    evidence: [
      CLASSIC('scripts/equipment-profiles-browser-check.mjs', 'equipment profile add/rename/delete, plate setup reset and machine stacks'),
      N('tests/equipment_profiles.test.js', 'profile delete protection/switch, plate setup reset and machine-stack removal'),
    ],
  },
  {
    ids: ['intent:fast-edit-end-time', 'intent:fast-edit-history', 'intent:fast-edit-start-time'],
    evidence: [
      N('tests/fasting_band_real.test.js', 'stopFastAtTime writes durationHours history entry'),
      N('tests/athlete_dashboard_b1_critical_actions.test.js', 'active fast start/end time edits validate and persist; history edit updates duration; invalid future/inverted edits rejected'),
    ],
  },
  {
    ids: ['intent:request-notifications', 'intent:ob-notif-enable'],
    evidence: [
      CLASSIC('scripts/settings-nav-browser-check.mjs', 'Settings reminders permission/request action rendered and wired'),
      N('tests/settings_3_regression.test.js', 'notification permission controls and backup/merge validation'),
      N('tests/notifications.test.js', 'permission/native bridges, scheduling, missed/rest/calibration messages and toggles'),
    ],
  },
  {
    ids: ['intent:gps-start', 'dest:sheet/quick-run', 'intent:route-map-reset'],
    evidence: [
      CLASSIC('scripts/active-run-browser-check.mjs', 'GPS run lifecycle start/pause/resume/finish and durable tracking'),
      CLASSIC('scripts/map-route-browser-check.mjs', 'consent-gated route map, map reset/overlays, laps, chart sync and revocation'),
      N('tests/gps_tracker_quality_contract.test.js', 'GPS tracking quality and completion contract'),
      N('tests/gps_native.test.js', 'native GPS bridge behavior and error paths'),
      N('tests/map_policy_and_consent_r2_r3.test.js', 'map policy and consent boundaries'),
    ],
  },
  {
    ids: [
      'intent:ob-next', 'intent:sex-gate-choice', 'intent:sex-gate-save',
    ],
    evidence: [
      BR('R7 fresh onboarding completes and lands on default new dashboard; explicit sex field'),
      CLASSIC('scripts/mandatory-sex-browser-check.mjs', 'onboarding and existing/legacy mandatory sex gate, save/continue, Back blocking and import normalization'),
      CLASSIC('scripts/onboarding-restore-browser-check.mjs', 'onboarding multi-step next/back, quick start and restore'),
      N('tests/sex_selection.test.js', 'canonical sex storage, required selection, page reset protection and import normalisation'),
      N('tests/onboarding_preferences.test.js', 'onboarding finish settings and recommendations'),
      N('tests/onboarding_draft.test.js', 'onboarding draft validation/round-trip'),
      N('tests/onboarding_should_show.test.js', 'fresh vs returning onboarding visibility'),
    ],
  },
  {
    ids: [
      'intent:reset-customize', 'intent:reset-settings-page', 'intent:reset-all-data',
      'intent:execute-reset', 'intent:apply-experience-preset',
      'intent:restore-experience-layout',
    ],
    evidence: [
      CLASSIC('scripts/customize-browser-check.mjs', 'Home customisation reset restores defaults without touching training'),
      CLASSIC('scripts/settings-interaction-browser-check.mjs', 'settings page reset and reset-all-data confirmation flow'),
      CLASSIC('scripts/settings-nav-browser-check.mjs', 'reset settings page and Data page reset-all-data action'),
      CLASSIC('scripts/m1-split-storage-browser-check.mjs', 'reset-all-data clears split storage and leaves a clean usable boot'),
      CLASSIC('scripts/active-reliability-browser-check.mjs', 'executeResetActiveDayMetrics clears active day draft and restores Undo safety'),
      CLASSIC('scripts/phase2-experience-browser-check.mjs', 'experience preset apply and restore previous layout'),
      CLASSIC('scripts/m1-rollback-browser-check.mjs', 'failed save rollback paths across reset/import'),
      N('tests/experience_presets.test.js', 'experience preset application, custom state and layout restore'),
      N('tests/studio3_home_corrective.test.js', 'Home customisation reset preserves protected sections and saved state'),
    ],
  },
  {
    ids: ['dest:sheet/fit-time', 'intent:apply-lighter-week'],
    evidence: [
      CLASSIC('scripts/phase3-adaptive-browser-check.mjs', 'fit-to-time preview/apply/restore original and retention'),
      N('tests/time_adaptation.test.js', 'time-adaptation preview/apply/restore model'),
      N('tests/lighter_week.test.js', 'lighter-week planning and apply semantics'),
      N('tests/block_deload_wiring.test.js', 'deload/lighter-week wiring'),
    ],
  },
  {
    ids: ['dest:sheet/workout-settings'],
    evidence: [
      CLASSIC('scripts/phase2-experience-browser-check.mjs', 'workout presentation sheets and switching on a live session'),
      N('tests/workout_presentation.test.js', 'workout presentation mode normalisation and publication'),
    ],
  },
  {
    ids: [
      'intent:apply-suggested-load', 'intent:confirm-pr-goal', 'intent:set-theme',
      'intent:set-unit', 'intent:set-week-start', 'intent:set-weight-goal',
    ],
    evidence: [
      CLASSIC('scripts/settings-nav-browser-check.mjs', 'settings units change and persistence plus settings route lookups'),
      CLASSIC('scripts/progress-hub-browser-check.mjs', 'week start day control switches calendar week_start'),
      CLASSIC('scripts/studio3-browser-check.mjs', 'appearance theme mode/accent apply and persist'),
      CLASSIC('scripts/weight-unit-browser-check.mjs', 'weight display unit conversion and canonical storage'),
      CLASSIC('scripts/athlete-dashboard-042-a2-browser-check.mjs', 'settings theme switch in preview shell'),
      CLASSIC('scripts/bodyweight-browser-check.mjs', 'bodyweight goal target/corridor edit persists'),
      N('tests/exercise_focus.test.js', 'suggested load application from focus owner'),
      N('tests/workout_correctness.test.js', 'PR goal and workout correctness paths'),
      N('tests/weight_unit.test.js', 'weight unit conversion and display'),
      N('tests/week_start.test.js', 'Monday/Sunday week start setting and projection'),
      N('tests/studio3_theme.test.js', 'theme modes, accents, normalization and migration'),
      N('tests/bodyweight_strength.test.js', 'bodyweight strength/context and goal semantics'),
    ],
  },
];

/** Flattened map; duplicate IDs are a hard authoring error. */
const CRITICAL_COVERAGE = new Map();
for (const group of groups) {
  for (const id of group.ids) {
    if (CRITICAL_COVERAGE.has(id)) throw new Error(`duplicate critical coverage id: ${id}`);
    if (!group.evidence.length) throw new Error(`critical coverage group for ${id} has no evidence`);
    CRITICAL_COVERAGE.set(id, group.evidence);
  }
}

/** New Phase B production capabilities (added to the preserved 731). */
const NEW_PHASE_B_CAPABILITIES = [
  {
    id: 'phase-b:today-decision', label: 'Today workout decision and primary action', type: 'production-capability',
    owner: 'js/dashboard/athlete-model.js + js/dashboard/view.js', risk: 'High',
    evidence: [NW('next Today starts the planned workout'), PB('Today golden values and primary actions'), N('tests/athlete_dashboard_b_production.test.js', 'Today production model golden values')],
  },
  {
    id: 'phase-b:training-brief-why', label: 'Training Brief and Why explanation', type: 'production-capability',
    owner: 'js/dashboard/athlete-model.js + js/dashboard/view.js', risk: 'High',
    evidence: [PB('Today Brief and Why disclosure in production render'), CLASSIC('scripts/athlete-dashboard-042-production-capture.mjs', 'real render capture of Brief/Why at phone and desktop')],
  },
  {
    id: 'phase-b:readiness-summary', label: 'Readiness summary with Today vs 28-day context', type: 'production-capability',
    owner: 'js/dashboard/athlete-model.js', risk: 'Medium',
    evidence: [PB('Today renders readiness score, baseline and freshness'), N('tests/athlete_dashboard_b_production.test.js', 'readiness adapter and production model')],
  },
  {
    id: 'phase-b:seven-day-strip', label: 'Last-seven-completed-days strip and day sheet', type: 'production-capability',
    owner: 'js/dashboard/athlete-model.js + js/dashboard/view.js', risk: 'Medium',
    evidence: [PB('seven-day strip and day dialog states'), CLASSIC('scripts/athlete-dashboard-042-production-capture.mjs', 'seven-day strip and history day sheet captures')],
  },
  {
    id: 'phase-b:today-indicators-personalisation', label: 'Configurable Today indicators (add/remove/reorder/lift/goal)', type: 'production-capability',
    owner: 'js/dashboard/view.js + js/ui/customize.js', risk: 'High',
    evidence: [PB('personalisation indicators replace/add/hide/reorder persists'), BR('dashboard personalisation adapter coverage'), N('tests/athlete_dashboard_b_production.test.js', 'indicator preference normalization/merge')],
  },
  {
    id: 'phase-b:today-active-resume', label: 'Active workout resume from Today', type: 'production-capability',
    owner: 'js/dashboard/dashboard-model.js + js/dashboard/view.js', risk: 'Critical',
    evidence: [NW('active workout resume from next Today, log, discard and Undo'), PB('active scenario shows Resume workout')],
  },
  {
    id: 'phase-b:history-day-sheet-handoff', label: 'Today/HISTORY day sheet and exact-record handoff', type: 'production-capability',
    owner: 'js/dashboard/view.js + js/activities.js', risk: 'High',
    evidence: [PB('History day dialog opens and hands off to exact History overlay'), NW('next History nav opens exact overlay')],
  },
  {
    id: 'phase-b:history-exact-overlay', label: 'History primary destination exact-record overlay', type: 'production-capability',
    owner: 'js/dashboard/view.js + js/activities.js', risk: 'Critical',
    evidence: [NW('next History edit/delete/Undo flow'), PB('History integration and back/focus restoration'), CLASSIC('scripts/activity-history-browser-check.mjs', 'exact record detail/actions')],
  },
  ...['overview', 'strength', 'load', 'conditioning', 'running', 'recovery', 'body', 'motorsport', 'consistency'].map((area) => ({
    id: `phase-b:analytics-${area}`, label: `Analytics ${area[0].toUpperCase()}${area.slice(1)} area`, type: 'production-capability',
    owner: 'js/dashboard/analytics-model.js + js/dashboard/view.js',
    risk: ['strength', 'load', 'recovery'].includes(area) ? 'High' : 'Medium',
    evidence: [
      BR(`rendered chart readability and responsive matrix includes ${area}`),
      PB(`nine Analytics areas render ${area} with ranges, charts, readout and tables`),
      N('tests/athlete_dashboard_b_production.test.js', 'production analytics projections and range fixtures'),
    ],
  })),
  {
    id: 'phase-b:analytics-ranges-previous-custom', label: 'Analytics ranges, previous window, custom range and compare toggle', type: 'production-capability',
    owner: 'js/dashboard/analytics-model.js + js/dashboard/view.js', risk: 'High',
    evidence: [PB('ranges 7D/30D/3M/1Y/All, custom range, previous/latest and compare toggle'), N('tests/athlete_dashboard_b_production.test.js', 'range boundaries, previous period and no-previous cases')],
  },
  {
    id: 'phase-b:analytics-chart-drilldown-tables', label: 'Interactive charts, selected point readout, drilldown, table and Back/focus', type: 'production-capability',
    owner: 'js/dashboard/view.js', risk: 'High',
    evidence: [PB('selected point, drilldown, tables and focus restoration'), BR('rendered chart labels, no overlap, points inside bounds and first-view fit')],
  },
  {
    id: 'phase-b:analytics-muscle-map', label: 'Analytics muscle map and accessible table', type: 'production-capability',
    owner: 'js/dashboard/view.js + js/analytics/strength-volume-detail.js', risk: 'Low',
    evidence: [PB('muscle map selectable rows, detail and accessible table'), N('tests/athlete_dashboard_a2_analytics.test.js', 'muscle map model/table goldens')],
  },
  {
    id: 'phase-b:strength-actual-observed-lead', label: 'Strength actual observed performance leads when actual goal selected', type: 'production-capability',
    owner: 'js/dashboard/strength-metrics.js + js/dashboard/strength-model.js + js/dashboard/analytics-model.js', risk: 'Critical',
    evidence: [N(B1_STRENGTH, '105x5 vs 92.5x5 actual goal; exact/qualifying labels; no e1RM substitution; all nine area audit'), BR('R1 strength UI metric/goal switches, legend/readout and lb units')],
  },
  {
    id: 'phase-b:strength-multiple-goals-units', label: 'Multiple actual/e1RM goals, unit-aware goals and observed rep targets', type: 'production-capability',
    owner: 'js/dashboard/strength-model.js + js/dashboard/analytics-model.js', risk: 'Critical',
    evidence: [N(B1_STRENGTH, 'multiple goals, 30-rep no evidence, lb conversion and no hardcoded kg'), BR('R1 multiple goals and lbs UI')],
  },
  {
    id: 'phase-b:strength-history-setup-scope', label: 'Strength historical cutoff, setup/convention scoping and canonical working sets', type: 'production-capability',
    owner: 'js/dashboard/strength-metrics.js + js/dashboard/strength-model.js', risk: 'High',
    evidence: [N(B1_STRENGTH, 'warm-up/partial/structured rows excluded; future/through-date cutoff; setup/convention isolation'), N('tests/athlete_dashboard_b_production.test.js', 'canonical strength accounting and actual goal historical date')],
  },
  {
    id: 'phase-b:personalise-goals-legacy-prgoals', label: 'Personalise additive actual/e1RM goals with legacy prGoals preserved', type: 'production-capability',
    owner: 'js/dashboard/persistence-contract.js + js/dashboard/view.js', risk: 'Critical',
    evidence: [
      N(B1_PERSIST, 'goals restored/merged/by-ID, malformed goals quarantined, legacy prGoals preserved'),
      N('tests/athlete_dashboard_b1_r10_strength_goals_boundaries.test.js', 'R10 missing/null/malformed/empty/mixed/duplicate/capacity goal boundaries preserve legacy prGoals and rich state'),
      BR('R2 goal restore confirmation and UI checks; R10 null/malformed rejection, missing-field preservation, explicit empty confirmation and quota rollback'),
      PB('actual+estimated goal add and legacy read-only row'),
    ],
  },
  {
    id: 'phase-b:personalise-transfer-fail-closed', label: 'Portable goals/layout transfer fail-closed, explicit layout opt-in and rollback', type: 'production-capability',
    owner: 'js/dashboard/persistence-contract.js + js/dashboard/layout-transfer.js + js/dashboard/view.js', risk: 'Critical',
    evidence: [
      N(B1_PERSIST, 'invalid/mixed/empty/missing/duplicate/oversized payloads fail closed; save-false/throw rollback; split/mirror'),
      N('tests/athlete_dashboard_b1_r10_strength_goals_boundaries.test.js', 'R10 portable transfer matrix incl. null goals-null, exact field preservation, rollback/quota and split/mirror recovery'),
      BR('R2/R3 malformed replacement, null rejection, empty goal confirmation, truthful layout result and save-failure rollback'),
      PB('portable transfer import/restore without layout opt-in'),
    ],
  },
  {
    id: 'phase-b:personalise-reset-preserves-training', label: 'Dashboard personalisation reset preserves training and goals', type: 'production-capability',
    owner: 'js/dashboard/view.js + js/ui/customize.js', risk: 'Critical',
    evidence: [NW('next Personalise reset preserves strengthGoals and training weeks'), N(B1_PERSIST, 'device-local reset preserves training, legacy prGoals and goals'), PB('reset preferences keeps goals and restores default layout')],
  },
  {
    id: 'phase-b:experience-switch-reversible', label: 'Reversible Classic/New dashboard switch', type: 'production-capability',
    owner: 'js/ui/customize.js + js/settings.js + js/dashboard/view.js', risk: 'High',
    evidence: [BR('existing profile intro Keep/Try/Classic switch persists'), PB('explicit Classic -> Settings Appearance -> next -> classic reversible'), CLASSIC('scripts/athlete-dashboard-042-production-browser-check.mjs', 'classic four-item nav preserved')],
  },
  {
    id: 'phase-b:upgrade-introduction-one-time', label: 'Existing-install dashboard introduction and dismissal', type: 'production-capability',
    owner: 'js/ui/customize.js + js/dashboard/view.js + js/state.js', risk: 'High',
    evidence: [N(B1_INTRO, 'existing state without pref shows intro once; explicit pref/active/onboarding defer'), BR('R7 existing profile intro Keep/Try/Escape dismissal and reload behavior')],
  },
  {
    id: 'phase-b:fresh-install-default-next', label: 'Fresh installs default to New dashboard', type: 'production-capability',
    owner: 'js/state.js + js/ui/customize.js', risk: 'High',
    evidence: [N(B1_INTRO, 'fresh boot seeds experience next; existing state stays classic'), BR('R7 fresh onboarding completes on default new dashboard without intro')],
  },
  {
    id: 'phase-b:demo-uses-next', label: 'Demo experience showcases New dashboard', type: 'production-capability',
    owner: 'js/demo/dataset.js + js/dashboard/view.js', risk: 'Medium',
    evidence: [BR('R7 `/demo` boots New dashboard with five primary items and Brief'), CLASSIC('scripts/demo-mode-browser-check.mjs', 'isolated demo storage, editing/finish, reset/exit and offline shell')],
  },
  {
    id: 'phase-b:appearance-theme-accent-link', label: 'Studio 3 theme/accent/surface integration in dashboard', type: 'production-capability',
    owner: 'css/dashboard-next.css + js/theme/tokens.js', risk: 'High',
    evidence: [BR('R4 Light/dark/black themes and all accents render with accessible CTA and no overflow'), CLASSIC('scripts/studio3-browser-check.mjs', 'appearance modes, accents, custom colour, reset and persistence'), PB('Light/dark/AMOLED theme and 200% text matrix')],
  },
  {
    id: 'phase-b:cache-dependency-invalidation', label: 'Dependency/revision dashboard cache with lazy inactive evaluation', type: 'production-capability',
    owner: 'js/dashboard/cache-keys.js + js/dashboard/athlete-model.js + js/dashboard/state.js', risk: 'High',
    evidence: [N(B1_CACHE, 'WeakMap revision invalidation, detached dependency signature skipping streams/GPS/photos, lazy analytics/today-only projections'), N('tests/athlete_dashboard_b_production.test.js', 'model cache deterministic/invalidation'), N('tests/athlete_dashboard_b1_performance_cache.test.js', 'benchmark/invalidation contract')],
  },
  {
    id: 'phase-b:persistence-schema-additive', label: 'Schema v24 additive persistence across boot/import/merge/restore/mirror', type: 'production-capability',
    owner: 'js/dashboard/persistence-contract.js + js/state.js + js/state/import-merge.js + js/settings.js', risk: 'Critical',
    evidence: [
      N(B1_PERSIST, 'v24 additive contract, older backups keep local, restore/rollback, split storage and Android mirror'),
      N('tests/athlete_dashboard_b1_r10_strength_goals_boundaries.test.js', 'R10 all-boundary matrix: general validation/merge, archive, snapshots, rollback, split storage, Android mirror helper and actual recovery bridge'),
      N('tests/athlete_dashboard_b_production.test.js', 'v24 contract export/import/merge/device-local prefs'),
      BR('R10 general backup restore rejects null/malformed/mixed goals, preserves missing-field local goals, confirms explicit empty, rolls back quota failure and survives reload'),
      N('tests/athlete_dashboard_a3_persistence_contract.test.js', 'A.3 additive contract baseline'),
    ],
  },
  {
    id: 'phase-b:local-only-privacy-offline', label: 'Device-local privacy boundary and zero external requests', type: 'production-capability',
    owner: 'js/dashboard/* + js/portability/export-sanitize.js', risk: 'Critical',
    evidence: [BR('every R1/R2/R4/R7 next-dashboard check records zero external requests and no console errors'), NW('next workflow suite records zero external requests'), N(B1_PERSIST, 'device-local prefs stripped from general backups and never adopted by restore/merge'), PB('next/classic dashboard checks zero external requests')],
  },
  {
    id: 'phase-b:chart-readable-labels', label: 'Readable chart labels and overlap/bounds checks across areas and widths', type: 'production-capability',
    owner: 'js/dashboard/view.js + css/dashboard-next.css', risk: 'High',
    evidence: [BR('R4 measured SVG rendered font >= 10.8px, no text overlap/outside bounds or clipped markers at 390/412/448/768/1440'), PB('mobile Analytics first-view chart fit and table/drilldown affordances')],
  },
];

/**
 * R11: executable New-shell navigation/return verification for the 37 baseline
 * Critical capabilities whose action owner remains in the preserved classic
 * surfaces. The path script performs every assertion named here through a real
 * Chromium session with the New dashboard enabled (direct New routes or the
 * reversible New→Classic→New switch).
 */
const NEW_NAVIGATION_EVIDENCE_PATH = 'scripts/athlete-dashboard-042-b1-new-navigation-browser-check.mjs';
const CLASSIC_ONLY_NEW_NAVIGATION = Object.freeze({
  'dest:sheet/quick-run': 'New Train quick-start Run opens the quick-run/GPS owner screen; Cancel returns to Train and New Home',
  'dest:sheet/workout-settings': 'New shell enters the cockpit via Train; Workout settings sheet opens/closes and returns to New Home',
  'dest:sheet/fit-time': 'New shell enters the cockpit via Train; Fit to time sheet opens/closes and returns to New Home',
  'intent:delete-bw-row': 'Reversible New→Classic→New switch exposes the classic Bodyweight sheet delete-bw-row control and returns to New dashboard',
  'intent:delete-ms-row': 'Reversible New→Classic→New switch exposes the classic Measures owner controls and returns to New dashboard',
  'intent:delete-photo': 'Reversible New→Classic→New switch exposes the classic Measures/photo owner and returns to New dashboard',
  'intent:delete-routine': 'New Plans → Routines menu exposes delete-routine; cancelling preserves the routine and returns to New Home',
  'intent:delete-routine-folder': 'New Plans → Routines folder menu exposes delete-routine-folder; cancelling preserves the folder and returns to New Home',
  'intent:execute-reset': 'New Settings Data & privacy exposes the reset-all-data execution confirmation; cancel returns with New data preserved',
  'intent:equipment-profile-delete': 'New Settings Equipment page exposes equipment-profile-delete and returns to New dashboard',
  'intent:reset-settings-page': 'New Settings Workout page exposes reset-settings-page confirmation; cancel returns to New dashboard',
  'intent:reset-customize': 'Reversible New→Classic switch exposes classic Home Customize reset-customize; returns to New dashboard',
  'intent:reset-all-data': 'New Settings Data & privacy exposes reset-all-data confirmation; cancel returns with New data preserved',
  'intent:measures-delete': 'Reversible New→Classic→New switch exposes classic Measures/photo owner controls and returns to New dashboard',
  'intent:pick-avatar': 'New Settings Profile panel exposes pick-avatar and returns to New dashboard',
  'intent:request-notifications': 'New Settings Notifications/Reminders exposes notification controls and returns to New dashboard',
  'intent:gps-start': 'New Train quick-start Run opens the GPS/quick-run owner screen; cancel returns to New Home',
  'intent:ob-notif-enable': 'New Settings Notifications/Reminders route is reachable from the New shell; classic onboarding check executes ob-notif-enable',
  'intent:apply-lighter-week': 'Reversible New↔Classic switch and New shell return verified; classic Progress lighter-week owner action is exercised by classic browser evidence',
  'intent:apply-suggested-load': 'Reversible New↔Classic switch and New shell return verified; classic cockpit suggestion action is exercised by classic browser evidence',
  'intent:confirm-pr-goal': 'Reversible New↔Classic switch and New shell return verified; classic Progress PR-goal owner action is exercised by classic browser evidence',
  'intent:edit-bw-row': 'Reversible New→Classic→New switch exposes the classic Bodyweight sheet edit-bw-row control and returns to New dashboard',
  'intent:edit-ms-row': 'Reversible New→Classic→New switch exposes the classic Measures owner edit controls and returns to New dashboard',
  'intent:edit-routine-note': 'New Plans → Routines menu exposes edit-routine-note; closing the menu returns to New Home',
  'intent:equipment-plates-reset': 'New Settings Equipment page exposes equipment-plates-reset and returns to New dashboard',
  'intent:fast-edit-end-time': 'New Train quick-start Fast opens the fasting sheet; End-time panel opens/cancels and returns to New Home',
  'intent:fast-edit-history': 'New Train quick-start Fast opens the fasting sheet; history edit panel opens/cancels and returns to New Home',
  'intent:fast-edit-start-time': 'New Train quick-start Fast opens the fasting sheet; start-time panel opens/cancels and returns to New Home',
  'intent:ms-sheet-photo-remove': 'Reversible New→Classic→New switch exposes the classic Measures/photo owner; classic photo evidence executes photo removal',
  'intent:remove-machine-stack': 'New Settings Equipment page with a seeded stack exposes remove-machine-stack and returns to New dashboard',
  'intent:apply-experience-preset': 'New Settings Modules applies a live experience preset and keeps the New dashboard shell',
  'intent:restore-experience-layout': 'New Settings Modules restores the previous custom layout after a preset and returns to New dashboard',
  'intent:set-theme': 'New Settings Appearance toggles light→dark mode and returns to New dashboard',
  'intent:set-unit': 'New Settings Units toggles weightUnit lbs→kg and returns to New dashboard',
  'intent:set-week-start': 'New Settings Plan & schedule toggles weekStartDay sun→mon and returns to New dashboard',
  'intent:set-weight-goal': 'Reversible New→Classic→New switch exposes the classic Bodyweight goal editor/save control; classic evidence saves the goal',
  'intent:route-map-reset': 'New Train quick-start Run reaches the GPS/run-map owner and returns; classic map evidence executes route-map-reset',
});

/** @param {Evidence[]} evidence */
const validateEvidence = (evidence) => {
  if (!Array.isArray(evidence) || evidence.length === 0) return ['missing evidence'];
  return evidence.filter((entry) => !entry || !entry.path || !entry.assertion || !entry.kind || !entry.mode)
    .map((entry) => `invalid evidence entry: ${JSON.stringify(entry)}`);
};

export { CRITICAL_COVERAGE, NEW_PHASE_B_CAPABILITIES, NEW_NAVIGATION_EVIDENCE_PATH, CLASSIC_ONLY_NEW_NAVIGATION, validateEvidence };
