// @ts-check
// =============================================================================
// BROWSER-CHECK INVENTORY (scripts/lib/browser-check-inventory.mjs)
//
// THE ONE authoritative list of required real-browser checks.
//
// `scripts/run-browser-checks.mjs` spawns this list, `tests/doc_facts.test.js`
// derives the documented count from it, the guard tests prove a specific check
// is still wired in, and the CI shard planner balances it across runners. A
// check exists here or it does not run; there is no second list to drift.
//
// `seconds` is a MEASURED wall-clock baseline from the successful GitHub
// `ubuntu-latest` web job in run 46803431244 (2 December 2026, the 65-check
// single-runner suite this sharding replaces). The runner prints a fresh
// duration for every check on every run, so when a check's cost changes
// materially, update its weight deliberately. It is a planning weight, never a
// pass/fail threshold: a slow runner is allowed to take longer.
//
// Local runs keep the full inventory in this order. CI partitions the same
// inventory into three balanced shards with `checksForShard`.
// =============================================================================

/**
 * Per-check timeout overrides. These checks boot the app repeatedly and
 * legitimately run past the 180 s default on a slow machine. A per-check
 * ceiling keeps a slow machine from failing a correct run without making every
 * failure wait longer.
 * @type {Readonly<Record<string, number>>}
 */
export const BROWSER_CHECK_TIMEOUT_SECONDS = Object.freeze({
  'scripts/gym-performance-browser-check.mjs': 300,
  'scripts/program-editor-browser-check.mjs': 300,
  // Six templates × two aspects plus ZIP/PNG encodes took 3.5 min on the local
  // machine; CI runners are slower, so give it a bounded 6-minute ceiling.
  'scripts/share-studio-browser-check.mjs': 360,
  // UX1 expanded from a visual pass into the full logging/persistence matrix.
  // A Linux runner finished it in 134.1 s; slower duplicate CI runs exhausted
  // both 180 s attempts. Keep every assertion and a finite per-check ceiling.
  'scripts/ux-active-workout-browser-check.mjs': 600,
  // The Home matrix (every theme × width, 432 assertions) has a measured CI
  // weight of 151.2 s, so a slower runner can pass 416/432 assertions and still
  // hit 180 s. Every assertion and the one retry stay; only the kill bound is
  // sized to the check's real cost.
  'scripts/home-today-browser-check.mjs': 480,
  // V7 Home/Train matrix: 81–120 s locally and 180+ s under CI shard load
  // (timed out once at 180 s and passed on retry). Keep every assertion and
  // the one timeout retry; only the kill bound follows the measured cost.
  'scripts/v7-home-train-browser-check.mjs': 540,
  // Locally measured at 199.5 s after a 180 s timeout retry on the 3-worker
  // preflight; the same check took 20.0 s on a clean re-run, so the cost is
  // load, not the check. The ceiling only absorbs a load spike; every assertion
  // and the one timeout retry stay.
  'scripts/touch-target-browser-check.mjs': 240,
  // 257.5 s locally on the retry after a 180 s timeout (105.0 s on CI); the
  // retried run passed every assertion. Sized to the measured local cost.
  'scripts/progress-hub-browser-check.mjs': 420,
  // 184.3 s locally on the retry (CI under 105 s); every assertion passed.
  'scripts/warmup-ramp-browser-check.mjs': 240,
  // WLC-10 added bodyweight/assisted layouts and completion/reload/History
  // matrices; the review correction adds band-resisted Push-Up, metadata-
  // filtered set options and kg/lbs assistance conversion (167.3 s in the full
  // local preflight). The Linux CI shard was previously killed at 180 s during
  // the final History assertion; keep the complete matrix and the one timeout
  // retry with a bounded ceiling sized to its measured cost.
  'scripts/set-row-browser-check.mjs': 480,
  // A5 adds pause/resume, rest-freeze/resume, reload restoration and finish-
  // while-paused scenarios; measured 136–152 s locally and the Linux CI shard
  // hit the 180 s default on both attempts. Keep every assertion and the one
  // retry with a bounded 5-minute ceiling.
  'scripts/rest-timer-browser-check.mjs': 480,
  // Backup/import exercises the full import sheet matrix including photo and
  // route restoration; Linux CI measured 126.8 s on a clean run and timed out
  // on both 180 s attempts under runner variance. Keep every assertion and
  // the one timeout retry; only the bounded kill ceiling is sized to cost.
  'scripts/backup-import-browser-check.mjs': 420,
  // Security/accessibility matrix measured 122.8–132.9 s on GitHub CI;
  // leave bounded headroom for shared-runner variance without changing any
  // assertion or the one timeout retry.
  'scripts/contrast-audit.mjs': 300,
  'scripts/mandatory-sex-browser-check.mjs': 300,
  'scripts/demo-mode-browser-check.mjs': 240,
  // Phase 2 boots several synthetic contexts plus a 320px/200% workout pass.
  'scripts/phase2-experience-browser-check.mjs': 480,
  // Phase 3 boots main, missed-session, quick-builder, break-return, 320px/200%
  // and demo contexts.
  'scripts/phase3-adaptive-browser-check.mjs': 420,
  // Studio 3.0 production appearance, Home customisation, icons and seasons
  // boot several synthetic contexts plus a 320px/200% pass.
  'scripts/studio3-browser-check.mjs': 300,
  // Production 0.42 dashboard matrix boots classic/next, mobile/desktop,
  // themes, 200% text, nine Analytics areas and persistence/transfer flows.
  'scripts/athlete-dashboard-042-production-browser-check.mjs': 300,
  // 0.42 Phase B.1 corrections: next-dashboard R1/R2/R4/R7 regression matrix.
  'scripts/athlete-dashboard-042-b1-regression-browser-check.mjs': 300,
  // 0.42 Phase B.1: new-dashboard-enabled critical workflows (workout,
  // History, Plans, Settings backup/connections, Personalise).
  'scripts/athlete-dashboard-042-b1-new-dashboard-workflows.mjs': 300,
  // 0.42 Phase B.1.1 R11: New-shell navigation/return for classic-owner
  // Critical capabilities (Train/GPS/Fasting/sheets, Plans/Routines, Settings,
  // Profile/measures/equipment and the reversible New↔Classic switch).
  'scripts/athlete-dashboard-042-b1-new-navigation-browser-check.mjs': 240,
  'scripts/athlete-dashboard-0421-remediation-browser-check.mjs': 300,
  // 0.43.0 M1 personalisation: backgrounds, presets, density, icons and
  // seasonal automatic icon flows boot several synthetic contexts.
  'scripts/m1-personalisation-browser-check.mjs': 300,
});

/**
 * @typedef {Object} BrowserCheck
 * @property {string} script repository-relative script path
 * @property {number} seconds measured wall-clock baseline in seconds
 */

/** @type {ReadonlyArray<BrowserCheck>} */
export const BROWSER_CHECK_INVENTORY = Object.freeze([
  // First: it is the only check that publishes a non-zero safe-area inset, so a
  // regression that hides controls under the status bar surfaces before the
  // slower feature checks run.
  { script: 'scripts/safe-area-browser-check.mjs', seconds: 51.8 },
  // Theme-wide: proves no rendered text is the same colour as its surface in
  // either mode before the slower feature checks run.
  { script: 'scripts/theme-visibility-browser-check.mjs', seconds: 42.6 },
  // Theme-wide, and stricter: measures AA against the backdrop actually painted
  // behind each text run (gradients included) and fails on new regressions.
  { script: 'scripts/contrast-audit.mjs', seconds: 164.9 },
  { script: 'scripts/home-today-browser-check.mjs', seconds: 151.2 },
  { script: 'scripts/move-day-browser-check.mjs', seconds: 18.3 },
  { script: 'scripts/customize-browser-check.mjs', seconds: 13.7 },
  { script: 'scripts/settings-nav-browser-check.mjs', seconds: 29.5 },
  // Connected Athlete: Garmin/Health Connect connected services, review,
  // source priority, diagnostics export and 200% layout.
  { script: 'scripts/connected-services-browser-check.mjs', seconds: 35.0 },
  { script: 'scripts/settings-navigation-browser-check.mjs', seconds: 22.1 },
  { script: 'scripts/settings-components-browser-check.mjs', seconds: 69.8 },
  { script: 'scripts/settings-scroll-browser-check.mjs', seconds: 20.5 },
  { script: 'scripts/settings-interaction-browser-check.mjs', seconds: 26.6 },
  { script: 'scripts/settings-contextual-browser-check.mjs', seconds: 12.1 },
  // Studio 3.0 production appearance, Home customisation, device-local icons
  // and seasonal themes across default/new-install/320px 200% contexts.
  { script: 'scripts/studio3-browser-check.mjs', seconds: 45.0 },
  // Studio 3.0 Home corrective pass: canonical ui.home/readiness/metrics,
  // protected readiness, pinned week, every grouped section hide/show, arbitrary
  // reorder, reset, legacy migration, reload and backup sanitisation/restore.
  { script: 'scripts/studio3-home-browser-check.mjs', seconds: 25.0 },
  // 0.43.0 M1 personalisation: local backgrounds (draft/save/cancel/limits/
  // missing recovery/pack), dashboard presets + undo, density, card size,
  // greeting, quick actions and seasonal automatic launcher icons.
  { script: 'scripts/m1-personalisation-browser-check.mjs', seconds: 35.0 },
  // Active workout reliability: debounce + visibility/pagehide flush,
  // navigation, stale-session guard, discard/finish cancellation, exactly-once
  // completion across replaced checkboxes and rapid one-tap races.
  { script: 'scripts/active-reliability-browser-check.mjs', seconds: 35.0 },
  { script: 'scripts/progress-hub-browser-check.mjs', seconds: 124.0 },
  { script: 'scripts/all-lifts-browser-check.mjs', seconds: 18.7 },
  { script: 'scripts/records-browser-check.mjs', seconds: 10.7 },
  { script: 'scripts/photo-browser-check.mjs', seconds: 20.2 },
  { script: 'scripts/measures-browser-check.mjs', seconds: 35.2 },
  { script: 'scripts/module-toggles-browser-check.mjs', seconds: 9.8 },
  { script: 'scripts/equipment-profiles-browser-check.mjs', seconds: 15.0 },
  { script: 'scripts/volume-guide-browser-check.mjs', seconds: 20.3 },
  { script: 'scripts/strength-volume-browser-check.mjs', seconds: 19.5 },
  { script: 'scripts/train-landing-browser-check.mjs', seconds: 39.5 },
  // V7 Home/Train implementation: all seven acceptance contracts, including
  // density persistence, week selection/Move/Undo, responsive split and 200% text.
  { script: 'scripts/v7-home-train-browser-check.mjs', seconds: 85.0 },
  { script: 'scripts/session-outline-browser-check.mjs', seconds: 26.7 },
  { script: 'scripts/ux-active-workout-browser-check.mjs', seconds: 134.1 },
  // 0.41.1: ordinary vs canonical structured golden volume accounting and
  // explanations, picker multi-select, previous fill, numbering, rest settings
  // and historical activity volume explanation.
  { script: 'scripts/logger-release-browser-check.mjs', seconds: 55 },
  // Combined WLC-10 bodyweight/assisted/band-classification matrix + WLC-05
  // six-cell effort row/picker flow; measured locally after both slices.
  { script: 'scripts/set-row-browser-check.mjs', seconds: 180.0 },
  // WLC-05 inline RIR/RPE cell, picker, settings UI, auto-complete and Off/RPE
  // row geometry at 390/412/320 (200% text). Measured 34.7 s locally.
  { script: 'scripts/wlc05-effort-browser-check.mjs', seconds: 35.0 },
  // Dedicated independent L/R RIR completion: config, invalid refusal,
  // left-only completion without rest, RIR 0 right completion + one rest,
  // edit/undo/redo and rapid taps.
  { script: 'scripts/independent-side-effort-browser-check.mjs', seconds: 42.0 },
  // Personalised Training Intelligence: per-exercise style/effort inheritance,
  // setup profiles, setup-aware stamps/switching and 320/390 200% layouts.
  { script: 'scripts/personalised-training-browser-check.mjs', seconds: 45.0 },
  // C1 performed-set identity: completed work blocks substitution, Add
  // alternative keeps the original key, and a swapped carry cannot inherit a
  // rep target. The review corrections add stale-context, persistence-failure,
  // malformed-history and custom-rollback scenarios. Measured 33.0 s locally.
  { script: 'scripts/c1-performed-identity-browser-check.mjs', seconds: 36.0 },
  // C2 observation ownership: blank new weigh-ins, explicit use-last, dated
  // drafts, no today fallback, canonical kg, and missing-vs-zero wellness.
  { script: 'scripts/c2-observation-browser-check.mjs', seconds: 24.0 },
  { script: 'scripts/tap-audit-browser-check.mjs', seconds: 45.7 },
  // New check, measured locally (36.4 s); refresh the weight after its first CI run.
  { script: 'scripts/navigation-origins-browser-check.mjs', seconds: 36.4 },
  { script: 'scripts/lg2-keyboard-browser-check.mjs', seconds: 11.6 },
  { script: 'scripts/warmup-ramp-browser-check.mjs', seconds: 6.3 },
  { script: 'scripts/rest-timer-browser-check.mjs', seconds: 76.6 },
  { script: 'scripts/rest-rating-browser-check.mjs', seconds: 50 },
  { script: 'scripts/superset-browser-check.mjs', seconds: 25.1 },
  { script: 'scripts/finish-review-browser-check.mjs', seconds: 37.3 },
  { script: 'scripts/active-run-browser-check.mjs', seconds: 63.5 },
  { script: 'scripts/recovery-metric-browser-check.mjs', seconds: 24.2 },
  { script: 'scripts/bodyweight-browser-check.mjs', seconds: 42.4 },
  { script: 'scripts/weight-unit-browser-check.mjs', seconds: 16.4 },
  { script: 'scripts/import-browser-check.mjs', seconds: 10.4 },
  { script: 'scripts/backup-import-browser-check.mjs', seconds: 47.3 },
  // Backup Resilience 2.0: encrypted OHB v2 export/restore, remote WebDAV
  // setup/upload/history, credentials isolation and responsive matrices.
  { script: 'scripts/backup-resilience-browser-check.mjs', seconds: 60.0 },
  // M1 data safety: OHB archive export/restore/cancel/corruption/snapshot,
  // legacy v4 streaming reader, legacy split migration/mirror/compact storage.
  { script: 'scripts/m1-data-safety-browser-check.mjs', seconds: 30.0 },
  { script: 'scripts/m1-split-storage-browser-check.mjs', seconds: 25.0 },
  // M1 failed-write rollback matrix and first-week baseline/readiness captures.
  // 0.40.1 historical 0 kg snapshot recovery workflow (preview, explicit ambiguous convention, backup, rollback).
  { script: 'scripts/hotfix-volume-recovery-browser-check.mjs', seconds: 16.0 },
  { script: 'scripts/m1-rollback-browser-check.mjs', seconds: 45.0 },
  { script: 'scripts/m1-first-week-browser-check.mjs', seconds: 45.0 },
  // Mandatory Sex: onboarding, existing/legacy profiles, blocking Back/direct/
  // restart/offline, Profile edit-only, import compatibility, themes and reflow.
  { script: 'scripts/mandatory-sex-browser-check.mjs', seconds: 55.0 },
  // Onboarding 2.0 + welcome restore continuity: multi-interest mapping, quick
  // start, draft restart, 320/200%, full preview/restore, resume, no-plan and long break.
  { script: 'scripts/onboarding-restore-browser-check.mjs', seconds: 48.0 },
  { script: 'scripts/muscle-load-browser-check.mjs', seconds: 8.5 },
  { script: 'scripts/running-analytics-check.mjs', seconds: 66.3 },
  { script: 'scripts/gym-performance-browser-check.mjs', seconds: 25.5 },
  { script: 'scripts/run-performance-browser-check.mjs', seconds: 23.2 },
  { script: 'scripts/recovery-performance-browser-check.mjs', seconds: 18.9 },
  { script: 'scripts/recovery-intelligence-browser-check.mjs', seconds: 32.0 },
  { script: 'scripts/program-detail-viewport-check.mjs', seconds: 53.5 },
  { script: 'scripts/program-editor-browser-check.mjs', seconds: 74.2 },
  { script: 'scripts/active-program-edit-browser-check.mjs', seconds: 48.5 },
  { script: 'scripts/plan-recommendations-browser-check.mjs', seconds: 51.7 },
  { script: 'scripts/plans-browse-browser-check.mjs', seconds: 20.6 },
  { script: 'scripts/plans-archive-browser-check.mjs', seconds: 9.7 },
  { script: 'scripts/plans-json-browser-check.mjs', seconds: 39.9 },
  { script: 'scripts/opengym-plan-browser-check.mjs', seconds: 7.9 },
  { script: 'scripts/plans-active-banner-browser-check.mjs', seconds: 31.1 },
  { script: 'scripts/plans-studio-browser-check.mjs', seconds: 35.0 },
  // Plans 3.0: active overview, training calendar scheduling/Undo, plan
  // analytics, builder hybrid/v2 prescriptions, week override + revisions.
  { script: 'scripts/plans-3-browser-check.mjs', seconds: 22.0 },
  { script: 'scripts/program-preview-consistency-browser-check.mjs', seconds: 20.8 },
  { script: 'scripts/jt-shed-simplified-browser-check.mjs', seconds: 20.3 },
  { script: 'scripts/workout-history-browser-check.mjs', seconds: 36.1 },
  { script: 'scripts/history-browser-check.mjs', seconds: 45.4 },
  { script: 'scripts/activity-history-browser-check.mjs', seconds: 60 },
  // 0.41.1: consent-gated route map lifecycle (no request before consent,
  // local mocked OSM tiles, overlays/legend, fullscreen/Escape, laps, chart
  // sync, revocation, hidden mode, blocked-provider fallback).
  { script: 'scripts/map-route-browser-check.mjs', seconds: 60 },
  // 0.41.2: canonical activity accounting, F45/HIIT detail transparency,
  // in-place imported activity RPE/notes/class-focus editing and timed
  // conditioning quick-start recording without GPS.
  { script: 'scripts/training-integrity-browser-check.mjs', seconds: 35 },
  // 0.42 Phase B: shipped production Athlete Dashboard behind the reversible
  // switch — Today, personalisation/persistence, portable layout transfer,
  // nine Analytics areas/ranges/charts/muscle map, states, responsive, themes.
  { script: 'scripts/athlete-dashboard-042-production-browser-check.mjs', seconds: 85 },
  // 0.42 Phase B.1 review corrections: R1 strength metric integrity, R2/R3
  // fail-closed transfer feedback, R4 chart readability/responsive/a11y and R7
  // introduction/default/demo regressions.
  { script: 'scripts/athlete-dashboard-042-b1-regression-browser-check.mjs', seconds: 110 },
  // 0.42 Phase B.1 new-dashboard-enabled critical workflows across Today,
  // workout logging/finish/discard, History, Plans, Settings and Personalise.
  { script: 'scripts/athlete-dashboard-042-b1-new-dashboard-workflows.mjs', seconds: 90 },
  // 0.42 Phase B.1.1 R11: New-shell navigation/return to classic-owner
  // surfaces plus the reversible New↔Classic switch.
  { script: 'scripts/athlete-dashboard-042-b1-new-navigation-browser-check.mjs', seconds: 45 },
  // 0.42.1 remediation: full-width layout measurements, unified range system,
  // primary History destination and restoration of detailed Progress reports.
  { script: 'scripts/athlete-dashboard-0421-remediation-browser-check.mjs', seconds: 60 },

  // Share Studio: recap entry, six templates in the real 1080×1920/1080 canvas,
  // PNG + multi-page ZIP downloads, presets across reopen, Escape/Back focus
  // return and the 320/200%-text layout. Export encodes dominate the cost.
  { script: 'scripts/share-studio-browser-check.mjs', seconds: 150 },
  { script: 'scripts/edit-saved-browser-check.mjs', seconds: 11.4 },
  // M3 logging/portability: convention controls, independent L/R sides, set
  // options (tempo/duplicate/rest scope), correction preview, training context
  // sheet + downloads/prompt, plan paste and routine JSON import/export.
  { script: 'scripts/m3-logging-portability-browser-check.mjs', seconds: 45.0 },
  { script: 'scripts/routines-browser-check.mjs', seconds: 50.8 },
  { script: 'scripts/exercise-picker-browser-check.mjs', seconds: 18.2 },
  { script: 'scripts/library-browser-check.mjs', seconds: 12.1 },
  { script: 'scripts/exercise-detail-browser-check.mjs', seconds: 16.4 },
  { script: 'scripts/copy-program-browser-check.mjs', seconds: 42.4 },
  { script: 'scripts/modal-accessibility-check.mjs', seconds: 24.7 },
  { script: 'scripts/hybrid-dashboard-browser-check.mjs', seconds: 17.0 },
  { script: 'scripts/core-ergonomics-check.mjs', seconds: 46.4 },
  { script: 'scripts/touch-target-browser-check.mjs', seconds: 30.8 },
  // Phase 2: personalised experience presets, upgrade preservation and
  // mid-workout Standard/Focus/Compact switching on one live session.
  { script: 'scripts/phase2-experience-browser-check.mjs', seconds: 65.0 },
  // Phase 3 adaptive planning & workout flexibility: schedule sheet preview/
  // apply/Undo, temporary gym switch stamping, fit-to-time apply/restore,
  // substitution prefs + alternative, finish keep-changes + Undo, quick
  // builder purity/start, break-return choice, 320px/200% sheets and demo.
  { script: 'scripts/phase3-adaptive-browser-check.mjs', seconds: 55.0 },
  // Public demo: isolated storage across real+demo tabs, editing/finishing a
  // mission-critical sample workout, Reset/Exit/Get started, blocked services
  // and offline shell continuity.
  { script: 'scripts/demo-mode-browser-check.mjs', seconds: 85.0 },
  // 0.41.0 Advanced Programming: legacy→canonical target conversion, structured
  // set-plan builder, policy/TM manager/settings, frozen occurrence snapshot,
  // structured segment logging, session override/Why explanation and receipt.
  { script: 'scripts/advanced-programming-browser-check.mjs', seconds: 45.0 },
  // Slowest in the suite: three full app boots, one with five years of history.
  // Last so it never delays a faster check's failure.
  { script: 'scripts/performance-baseline.mjs', seconds: 35.3 },
]);

/** CI runs the inventory on three independent runners. */
export const BROWSER_CHECK_SHARD_COUNT = 3;

/**
 * The timeout ceiling for one check: its measured override, or null for the
 * runner's global default.
 * @param {string} script
 * @returns {number|null}
 */
export function checkTimeoutSeconds(script) {
  return BROWSER_CHECK_TIMEOUT_SECONDS[script] ?? null;
}

/**
 * Stable fingerprint of the exact inventory and shard count. Artifact reports
 * carry it so an aggregate run cannot validate a report produced by a different
 * list, even if the declared total happens to match.
 * @param {ReadonlyArray<BrowserCheck>} inventory
 * @param {number} shardCount
 */
export function browserInventoryFingerprint(inventory = BROWSER_CHECK_INVENTORY, shardCount = BROWSER_CHECK_SHARD_COUNT) {
  const text = `v1|${shardCount}|${inventory.map((entry) => entry.script).join('|')}`;
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

/** @param {number} value @param {string} name */
function requirePositiveInteger(value, name) {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer, got ${String(value)}`);
  }
}

/**
 * Partition the inventory into duration-balanced shards.
 *
 * Longest-processing-time first: sort by measured seconds (descending), then
 * add each check to the currently lightest shard. Ties break on inventory order
 * so the same inventory always produces the same plan. Returned shards keep
 * INVENTORY order, so the safe-area/theme checks still run first inside a shard
 * when they land there.
 *
 * @param {{ shards?: number, inventory?: ReadonlyArray<BrowserCheck> }} [options]
 * @returns {Array<{ index:number, totalSeconds:number, checks:Array<BrowserCheck> }>}
 */
export function partitionBrowserChecks(options = {}) {
  const inventory = options.inventory ?? BROWSER_CHECK_INVENTORY;
  const shardCount = options.shards ?? BROWSER_CHECK_SHARD_COUNT;
  requirePositiveInteger(shardCount, 'shard count');
  if (shardCount > inventory.length) {
    throw new Error(`cannot make ${shardCount} non-empty shards from ${inventory.length} checks`);
  }

  const order = new Map();
  inventory.forEach((entry, index) => {
    if (!entry?.script || typeof entry.script !== 'string') throw new Error(`inventory entry ${index} has no script`);
    if (!Number.isFinite(entry.seconds) || entry.seconds <= 0) throw new Error(`${entry.script} needs a positive weight`);
    if (order.has(entry.script)) throw new Error(`duplicate browser check: ${entry.script}`);
    order.set(entry.script, index);
  });

  const bins = Array.from({ length: shardCount }, (_, index) => ({
    index: index + 1,
    totalSeconds: 0,
    checks: /** @type {Array<BrowserCheck>} */ ([]),
  }));
  const sorted = [...inventory].sort((a, b) => b.seconds - a.seconds || order.get(a.script) - order.get(b.script));
  for (const entry of sorted) {
    let target = bins[0];
    for (const bin of bins) {
      if (bin.totalSeconds < target.totalSeconds) target = bin;
    }
    target.checks.push(entry);
    target.totalSeconds += entry.seconds;
  }

  return bins.map((bin) => ({
    index: bin.index,
    totalSeconds: Number(bin.totalSeconds.toFixed(1)),
    checks: bin.checks.sort((a, b) => order.get(a.script) - order.get(b.script)),
  }));
}

/**
 * The inventory entries assigned to one shard.
 * @param {number} index 1-based shard index
 * @param {number} [total] shard count
 * @returns {Array<BrowserCheck>}
 */
export function checksForShard(index, total = BROWSER_CHECK_SHARD_COUNT) {
  requirePositiveInteger(index, 'shard index');
  requirePositiveInteger(total, 'shard total');
  if (index > total) throw new Error(`shard index ${index} is outside 1..${total}`);
  return partitionBrowserChecks({ shards: total })[index - 1].checks;
}
