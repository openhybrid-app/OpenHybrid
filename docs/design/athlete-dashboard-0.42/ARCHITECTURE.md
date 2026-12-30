# Athlete Dashboard 0.42 — proposed architecture

## Boundary

```mermaid
flowchart LR
  S[(one appState · schema v24)] --> A[Canonical activity accounting]
  S --> R[Readiness / recovery owners]
  S --> P[Plan & EffectiveDay owner]
  S --> M[Strength / running / bodyweight models]
  A --> D[Dashboard view-model]
  R --> D
  P --> D
  M --> D
  D --> W[Configurable widgets]
  W --> UI[Studio 3.0 Home dashboard]
  S -. optional future explicit sync .-> Y[Self-hosted relay]
```

The dashboard is a **read model and presentation layer**, not a new store.
`appState` remains the single mutable state; IndexedDB streams remain where
they are. No widget writes training data.

## Pure model layers

### 1. Canonical activity accounting (delivered in 0.41.2)

`js/activities/accounting.js` exposes:

- `buildCanonicalActivitySessions(state, options)` — one physical session per
  stable identity with source/provenance, local date, start/end where known,
  classification/subtype, duration, RPE, physiology/provider evidence,
  eligibility flags, completeness and linked recording id.
- `aggregateActivitySessionsByDay(...)` / `dailyActivityAccounting(...)` —
  modality-separated daily totals (strength, running, walking, conditioning,
  endurance, motorised, mind-body, other) plus the compatibility timeline.
- `buildActivityContributionModel(state, activity)` — exact included/excluded
  contribution, missing evidence, confidence, duplicate/reconciliation state.

Dashboard widgets read this model (or models already built on it) and never
reparse `state.weeks` or `manualActivities` differently.

### 2. Existing domain owners reused unchanged

| Question | Owner | Dashboard output |
| --- | --- | --- |
| How recovering? | `js/analytics/readiness.js`, `recovery-baseline.js`, `recovery-overview-model.js` | Readiness band/score, confidence, supporting changes, missing/stale signals |
| What today? | `coaching/effective-day.js`, `home/today-card.js`, `brain/day-verdict.js` | One decision/action; dashboard never overrides the plan |
| Better athlete? | `strength/e1rm.js`, `strength/records.js`, `analytics/running-detail.js`, `analytics/endurance.js` | Comparable strength/running trends, records, labelled estimates |
| Fatigue sources? | `buildHybridTrainingLoad`, canonical categories | Modality load/minutes, high-intensity exposure, provider units separate |
| Goals? | `metrics/bodyweight.js`, body composition models, plan progress | Trend, target corridor, goal distance; no tissue claims or ETA fabrication |
| Balanced? | `analytics/hybrid-balance.js`, `analytics/volume-guide.js` | Strength vs human-powered conditioning/endurance split; muscle credits as heuristic |

### 3. Proposed dashboard view-model (not implemented in 0.41.2)

A new pure module `js/dashboard/model.js` (name illustrative) would compose:

```js
buildAthleteDashboard(state, { today, tz, range, widgetPrefs }) => {
  date, athlete, briefing, status,
  week: { days, workload, unratedCoverage },
  trends: { load, readiness, strength, running, bodyweight },
  dimensions: { resistance, running, conditioning, motoring, recovery, body },
  records, goals, dataQuality, provenance, widgets
}
```

Rules:

- Every tile is a snapshot of an existing owner's output plus a `source`,
  `provenance` (`measured | estimated | user-entered | mixed`), `confidence`
  and `updatedAt`.
- Widget configuration is device-local presentation preference (same pattern as
  `settings.ui.home`: ordered id list + hidden set), not training data and not
  synced unless the athlete explicitly exports settings.
- A missing owner input yields an honest empty/limited state; no synthetic demo
  numbers in production.

## Widget contract

Each widget descriptor declares: id, title, question answered, required data,
render model, empty state, provenance, accessible text summary and allowed
sizes. Initial catalogue (12–14 widgets, not a wall of cards):

1. Daily briefing + readiness answer
2. Unified training week / calendar
3. Weekly workload + usual-week comparison
4. Fitness & fatigue trend (ATL/CTL/TSB)
5. Strength performance / key lifts
6. Running performance
7. F45 & conditioning
8. Motorsport / external sport (separate)
9. Muscle exposure (heuristic credits)
10. Recovery & HRV baseline
11. Sleep
12. Body composition trend & goal
13. Records & long-term trends
14. Data provenance / confidence / missing data

Default mobile order: briefing → week → workload → strength → recovery →
running/conditioning → body → records → provenance. Desktop may use a two-column
grid with briefing/trend spanning. The athlete can hide/reorder; Today/plan
decision and safety/readiness context are never hidden by layout preferences.

## Optional self-hosted / cross-device sync (future, opt-in)

Requirements for any future sync design:

- No central OpenHybrid service. A self-hosted relay is an optional user-owned
  endpoint; the app remains fully functional offline and without configuration.
- Sync only **append-only immutable session identities** and explicit settings
  with stable ids, local dates and provenance metadata; conflict resolution is
  deterministic and user-visible. Never last-writer-wins on ambiguous training
  records.
- Credentials stay in Android Keystore/device secret storage; backups exclude
  them. Export/import and local backup remain first-class alternatives.
- Duplicate detection uses session identity + exact source recording identity,
  not date equality. Ambiguous same-day matches are presented for review.
- A sync receipt reports what was uploaded/downloaded/merged/skipped and never
  claims success on partial failure.
- No sync code should be implemented until approved as a separate milestone;
  0.41.2 only records the architectural boundary.

## Migration and compatibility

Schema v24 already carries every field the dashboard reads. Dashboard config
can be added as an optional settings-like preference in a later additive
sanitized shape if approved; no migration is required for the read-only
foundation. Historical sessions remain readable through the same canonical
accounting path.

## Phase B production promotion (shipped 0.42.0, B.1.2 corrections)

**Status:** implemented and released as **OpenHybrid 0.42.0** (Android
versionCode 1665, schema v24, protected PR #46 squash merge `b9caeeae`, tag
`v0.42.0`) after exact-head checks, live production acceptance and independent
public download verification. Final release evidence is in
[`docs/release-0.42.0/README.md`](../../release-0.42.0/README.md). Physical
Pixel 8 Pro and live Garmin/Health Connect validation remain post-release owner
gates.

The proposed pure view-model layers above are implemented in production under
`js/dashboard/` (`period.js`, `strength-accounting.js`, `strength-metrics.js`,
`strength-model.js`, `dashboard-model.js`, `analytics-model.js`,
`athlete-model.js`, `cache-keys.js`) with a DOM renderer in
`js/dashboard/view.js`, additive fail-closed persistence in
`js/dashboard/persistence-contract.js` + `js/dashboard/layout-transfer.js`, and
R1 selected-metric observed-strength model. The production experience is gated
by the reversible `settings.ui.dashboard.experience` preference: fresh
installations default to `next`, existing installations stay `classic` until
an explicit once-only dismissible introduction choice, and explicit preferences
always win. Cache keys use a managed `WeakMap` revision token for live state
and a dependency-scoped signature skipping huge unrelated fields for detached
state, with lazy inactive Analytics evaluation. No new store, backend, sync
service, framework or schema version was added: `appState` remains the single
mutable v24 state with additive root `strengthGoals` and device-local
`settings.ui.dashboard`. See
[`phase-b/01-architecture-and-persistence.md`](phase-b/01-architecture-and-persistence.md)
and [`phase-b/11-b1-correction-register.md`](phase-b/11-b1-correction-register.md)
for the exact module map, privacy boundaries, merge/restore/rollback rules and
manual gates.
