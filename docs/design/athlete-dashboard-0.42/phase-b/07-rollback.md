# Phase B — rollback procedure (B.1.2 updated)

## 1. Experience rollback (no data migration required)

- **Settings → Appearance → Personalise further → Classic**, or **Personalise →
  Switch back to classic dashboard**.
- Sets `settings.ui.dashboard.experience = 'classic'`, saves through the state
  owner, restores the classic four-item navigation/Home/Progress renderers and
  leaves all training records, goals, legacy `prGoals` and backups untouched.
- The classic experience remains the default for existing installations until
  the user explicitly chooses New (or accepts the introduction). Fresh
  installations default to New (seeded explicit `experience:'next'`) and can
  switch to Classic without losing data.
- Existing installations without a dashboard preference see one-time
  non-destructive introduction; Escape/Close/Keep Classic stays on Classic and
  remembers the choice locally. Nothing is deleted or rewritten by the intro.
  Existing state is not given an explicit `experience` preference during boot;
  only an explicit user choice/Try New persists an experience value.

## 2. Build/code rollback

- Phase B/B.1 production changes are isolated on branch
  `opencode/athlete-dashboard-0.42-b` and additive to the accepted A.3.1
  preview/base (`d7d271b6`). Reverting the Phase B commits or deploying the
  previous verified 0.41.2/0.42 build returns the classic UI.
- No schema bump occurred; older/pre-0.42 builds ignore unknown
  `state.strengthGoals` and `settings.ui.dashboard` fields. Backups from this
  candidate remain readable by older v24 builds; legacy `prGoals` never
  rewritten.
- R5 cache (`js/dashboard/cache-keys.js`, lazy adapters) is in-memory only and
  has no persistence. Reverting those modules/state hooks returns the previous
  model cache with no stored-data impact; `sw.js`/build-id are regenerated with
  `npm run build-id:gen`/`npm run precache:gen` (never hand-edited).

## 3. Additive persistence rollback

- **Goals:** remove individual goals in Personalise, restore a pre-change
  backup, or explicitly confirm an empty-goal replacement. A replace restore
  from an older backup lacking `strengthGoals` preserves local goals; malformed/
  invalid/incoming goal arrays are rejected fail-closed without partial writes.
- **Layout:** `Reset dashboard layout & indicators` clears custom preferences
  while keeping experience `next`, training, goals and legacy targets; or
  switch to Classic. Device-local layout is excluded from general backups;
  explicit portable transfer can re-import under the user's control. Malformed
  layout fails closed; restore applies layout only with explicit opt-in and
  reports when layout was absent/preserved.
- **Save failure:** `commitDashboardTransfer` snapshots only additive fields
  and rolls back both in-memory and persisted additive state on save `false`/
  throw, reporting `rollbackPerformed`/`saveFailed`; unrelated UI prefs stay
  untouched. Preference/goal mutations roll back and show an error if save
  fails.
- **Empty goals confirmation:** restore with empty `strengthGoals` over existing
  local goals requires an explicit confirmation action (`confirmClearGoals`);
  cancel or any validation failure leaves goals/layout unchanged.
- **Missing vs null vs empty (R10):** missing `strengthGoals` (older v24
  backup/mirror) preserves local goals; `null`, wrong type, malformed or mixed
  arrays are rejected with accurate reasons (`goals-null`, `goals-not-array`,
  row reasons) before any mutation on replace, portable restore, merge evidence,
  snapshot restore and Android mirror/bridge recovery. Explicit `[]` over
  local goals requires dedicated confirmation; cancel leaves all bytes
  unchanged. Legacy `prGoals` is never rewritten.
- **Strict primitive validation (R16):** booleans, arrays, objects, blank or
  malformed numeric strings in `weightKg`/`weight`/`reps` and non-string
  `id`/`exercise`/`type`/`label`/`unit` are quarantined with accurate reasons
  (`invalid-weight`, `invalid-reps`, `invalid-id`, `invalid-exercise`,
  `missing-exercise`, `invalid-type`, `invalid-label`, `invalid-unit`) before
  any conversion; malformed replacement preserves local state, merge reports
  rejects, and legitimate numeric strings/optional missing semantics remain
  compatible.
- **Android mirror/split storage:** state remains v24; missing additive fields
  are accepted as legacy, malformed additive mirror content fails closed to the
  caller's fallback state without overwriting a raw invalid mirror during
  recovery; split slices carry root additive fields unchanged; round-trip
  verified.
- **Rollback snapshot:** `createRollbackSnapshot`/`restoreRollbackSnapshot` in
  `js/dashboard/persistence-contract.js` validate JSON/schema and additive
  fields (R10); malformed/wrong-schema/malformed-additive snapshots fail closed
  with an accurate reason and return no state.
- **Rollback verification evidence:** `tests/athlete_dashboard_b1_r10_strength_goals_boundaries.test.js`
  (7 tests) and the browser R10 group in
  `scripts/athlete-dashboard-042-b1-regression-browser-check.mjs` cover restore,
  merge, archive/snapshot, mirror/bridge, split, rollback and quota/reload.

## 4. Release/publication rollback

This candidate is not merged, deployed, publicly tagged or published. If a
future approved release has a regression, revert to the previous
signed/verified build and previous Worker deployment per `docs/DEPLOYMENT.md`;
do not rewrite or delete athlete data. Private Android review artifacts live
outside Git under `OpenHybrid-Private-Migration/candidate-0.42.0-1665/` and
prior release/candidate artifacts are preserved. Release/publication actions
require separate owner approval.
