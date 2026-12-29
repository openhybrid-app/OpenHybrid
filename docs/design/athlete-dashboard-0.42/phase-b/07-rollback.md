# Phase B — rollback procedure

## 1. Experience rollback (no data migration required)

- **Settings → Appearance → Personalise further → Classic**, or **Personalise →
  Switch back to classic dashboard**.
- Sets `settings.ui.dashboard.experience = 'classic'`, saves through the state
  owner, restores the classic four-item navigation/Home/Progress renderers and
  leaves all training records, goals, legacy `prGoals` and backups untouched.
- The classic experience is the default when `settings.ui.dashboard` is absent or
  invalid. Classic and next read the same `appState`; switching is lossless.

## 2. Build/code rollback

- Phase B production changes are isolated on branch
  `opencode/athlete-dashboard-0.42-b` and are additive to the accepted A.3.1
  preview/base (`d7d271b6`). Reverting the Phase B commit(s) or deploying the
  previous verified 0.41.2/0.42 build returns the classic UI.
- No schema bump occurred; older/pre-0.42 builds ignore unknown
  `state.strengthGoals` and `settings.ui.dashboard` fields. Backups from this
  candidate remain readable by older v24 builds; legacy `prGoals` never
  rewritten.
- Build/precache identities are regenerated with `npm run build-id:gen` and
  `npm run precache:gen`; never hand-edit generated asset lists.

## 3. Additive persistence rollback

- **Goals:** remove individual goals in Personalise or restore a pre-change
  backup. A replace restore from an older backup that lacks `strengthGoals`
  preserves local goals; a restore with an additive goals array replaces them.
- **Layout:** `Reset dashboard layout & indicators` (keeps experience `next`,
  goals and legacy targets) or switch to Classic. Device-local layout is not in
  general backups; explicit portable transfer can be re-imported under the
  user's control.
- **Save failure:** preference/goal/transfer mutations roll back the in-memory
  change and show an error if `saveStateToLocalStorage` fails.
- **Android mirror/split storage:** state remains v24; corrupt mirror restore
  fails closed to the caller's fallback state; split slices carry root additive
  fields unchanged.
- **Rollback snapshot:** `createRollbackSnapshot`/`restoreRollbackSnapshot` in
  `js/dashboard/persistence-contract.js` validate JSON/schema; malformed or
  wrong-schema snapshots fail closed.

## 4. Release/publication rollback

This candidate is not merged, deployed, tagged or published. If a future
approved release has a regression, revert to the previous signed/verified build
and previous Worker deployment per `docs/DEPLOYMENT.md`; do not rewrite or
delete athlete data. Release/publication actions require separate owner
approval.
