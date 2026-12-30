# Phase A.3 — R7 additive persistence contract (owner review, not activated)

**Schema remains v24. No production persistence/settings key/migration is
added or activated in A.3.** The pure contract module
`prototype/athlete-dashboard-0.42-a2/persistence-contract.js` and its tests
exist only for owner review; production code does not import them and preview
state remains in memory/URL only.

## 1. Schema and compatibility

- `state.schemaVersion` stays **24** throughout `applyAdditiveContract`,
  export/import/merge/restore/rollback and Android mirror round-trips.
- **Legacy numeric `state.prGoals` and all training history are preserved
  verbatim.** `inspectLegacyPrGoals` is read-only, never rewrites/retargets or
  re-types legacy numeric estimated-1RM goals; malformed legacy values remain
  preserved with an inspection note.
- Older v24 additive payloads without goals/preferences keep the device's local
  additive goals/preferences and still fill missing legacy `prGoals` targets.
- Any future activation would still require maintainer approval, a separate
  approved schema version (or additive migration), backup/version guard,
  settings registry/sanitizer, destination/action-intent registration for any
  editor route, docs/privacy updates and full production preflight/Android
  gates.

## 2. Additive fields

### `state.strengthGoals` (array, bounded to 200)

Normalised stored shape:

```js
{
  id: 'goal-actual-bench-120x5', // stable ^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$
  exercise: 'Barbell Bench Press', // canonical catalogue name when resolvable
  label: 'Bench 120×5',          // cleaned display text, <=80 chars
  type: 'actual',                // 'actual' | 'estimated_1rm'
  weightKg: 120,                 // canonical kg (lbs inputs converted via owner)
  unit: 'kg',
  reps: 5                        // actual only; integer 1..10000; absent for estimated
}
```

- Actual goals require observed completed working sets at/above target load and
  reps in the comparable setup/convention bucket; estimated 1RM never satisfies
  an actual goal (evaluation remains with the existing goal/record owners, not
  this contract module).
- Estimated goals store an estimated-1RM target and must not carry `reps`.
- Validation quarantines malformed entries with reasons (`not-object`,
  `invalid-id`, `duplicate-id`, `invalid-type`, `missing-exercise`,
  `invalid-unit`, `invalid-weight`, `invalid-reps`,
  `reps-not-allowed-for-estimated`, `limit-exceeded`) without throwing or
  dropping valid siblings. Inputs are never mutated.

### `settings.ui.dashboard` (device-local preferences)

```js
{
  performance: {
    indicators: [
      { id: 'ind-load', kind: 'load', hidden: false },
      { id: 'ind-lift-bench', kind: 'lift', lift: 'Barbell Bench Press', hidden: false },
      { id: 'ind-goal-1', kind: 'goal', goalId: 'goal-actual-bench-120x5', hidden: false }
    ]
  },
  presentation: { nav: 'five', todayStyle: 'performance', artwork: true }
}
```

- Indicator kinds allowlist: `load, lift, goal, running, conditioning, cycling,
  bodyweight, recovery, consistency, motorsport`; bounded to 16 indicators,
  unique IDs, boolean hidden. Unknown/future kinds fail closed (quarantined),
  missing lift/goal refs quarantine; a stored lift/goal reference that later
  disappears remains stored so the UI can show an honest unavailable state or
  omit it.
- Presentation: `nav` ∈ `five|four` (default five), `todayStyle` ∈
  `performance|athletic|overview` (default performance), `artwork` boolean
  (default true). Invalid values fall back to defaults and are quarantined.
- Empty indicator list is valid (user may hide all indicators; training data is
  never deleted).
- **Device-local behaviour:** preferences are not athlete training data and are
  never merged from another device. In `merge` mode the local device's
  preferences are preserved (incoming preferences reported as a conflict); in
  `restore` mode validated incoming preferences are applied only when the
  payload supplies them and the owner opts in with `restoreLayout: true`. Resetting dashboard preferences clears only
  `settings.ui.dashboard` (other UI prefs, goals, legacy prGoals and training
  history remain).

## 3. Operation semantics

| Operation | Contract |
|---|---|
| **Apply/normalise** | `applyAdditiveContract(state)` returns a cloned v24 state with validated goals/preferences, quarantined reports, preserved `legacyPrGoals`; idempotent; rejects non-object/wrong schema without mutation |
| **Export** | `exportAdditivePayload(state)` deterministic JSON with `contract`, `schemaVersion: 24`, normalised `strengthGoals`, optional `dashboardPreferences` with `includeLayout: true`, copied `legacyPrGoals` |
| **Import validation** | JSON/contract/schema check; malformed JSON/wrong contract/future schema fails closed and returns untouched local state; malformed goal/pref entries quarantined while valid siblings import |
| **Merge** | Local goal IDs win conflicts (reported); unique incoming goals appended up to limit; device-local preferences preserved; legacy `prGoals` local keys win conflicts, missing incoming keys filled; training history untouched |
| **Restore** | Validated incoming goals replace local goals when payload supplies an array; validated incoming preferences replace local preferences only with explicit restoreLayout opt-in and a valid supplied layout; missing additive fields keep local goals/prefs; legacy local keys still preserved, missing filled; training history untouched |
| **Rollback** | `createRollbackSnapshot`/`restoreRollbackSnapshot` validate JSON + schema and restore exact pre-operation snapshot; corrupt/wrong schema fails closed |
| **Android app-private mirror** | `androidMirrorRoundTrip` normalises + serialises full v24 state and verifies JSON round-trip; `restoreAndroidMirror` validates schema/normalisation and returns either validated state or the untouched fallback state on corrupt/unsupported mirror (atomic contract) |
| **Device-local reset** | `resetDeviceLocalDashboardPreferences` resets only dashboard preferences; goals/legacy targets/training untouched |

## 4. Tests

`tests/athlete_dashboard_a3_persistence_contract.test.js` (8 tests) covers
legacy preservation, validation/canonicalisation/quarantine, preference
allowlist/defaults/limits, v24 application/idempotence, export/import merge,
older-v24 restore + malformed/future rejection + rollback, Android mirror
atomic round-trip/corrupt fallback, and device-local preference reset.
