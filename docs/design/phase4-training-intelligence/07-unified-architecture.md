# 07 — Unified coaching architecture

## 7.1 Design goals and constraints

- **One effective day, one disposition, one explanation.** Every coaching
  surface reads the same derived objects; renderers only format.
- **Preserve local-first, deterministic, offline operation.** Pure functions of
  `(appState, programme, date, context)`; no network, AI service, permission,
  clock dependency inside models (pass `todayISO`/`now`), no randomness.
- **Reuse existing owners.** `completion-policy`, `schedule/week`,
  `programs/week-overrides`, `programs/phase`, `readiness`,
  `training-load`, `risk`, `recovery-context`, `engine`,
  `adaptive-progression`, `weekly-aggregate`, `hybrid-score`.
- **Additive schema only.** Derived recommendation/verdict objects are never
  persisted (recomputed deterministically). Any new persisted input (goals,
  event dates, dismissal) is additive and requires validation, backup/restore,
  export/import, migration and demo-isolation coverage before shipping.
- **No mandatory interaction.** New guidance is informational/optional, with
  existing preview/apply/Undo for any mutation.

## 7.2 Core derived models

### A. `EffectiveDay` (new pure resolver; proposed location
`js/coaching/effective-day.js` or inside `js/schedule` + `js/programs` helpers)

Resolves what today actually is, reading existing owners in a fixed order:

```js
resolveEffectiveDay({ state, program, dateISO, days })
// ->
{
  dateISO, weekday, weekKey, weekNumber, programId, activationId,
  source: 'one-off' | 'week-override' | 'moved' | 'rotated' | 'skipped'
        | 'base' | 'rest' | 'none',
  schedule: { day, scheduledDate, originalDate, fixed, fixedReason, moved,
              movedAway, skipped, postponed } | null,
  blueprint,                      // dayBlueprintForWeek(...)
  kind: { hasGym, hasRun, isRest, label }, // classifyPlannedSession(blueprint)
  session: {                      // from effective blueprint + week data
    title, liftNames, setsPlanned, adaptivePrescription,
    adapted, adaptationKind, returnAdjusted, equipmentProfileId,
    oneOff, estimatedMinutes
  } | null,
  completion: evaluateSessionCompletion(...),
  phase: resolveProgramPhase(program, weekNumber, state),
  flags: {
    isRest, isSkipped, isMovedAway, isMovedIn, isOneOff,
    isAdapted, isReturnAdjusted, isDeload, isBaselineBuilding
  },
  unknown: ['...']                // explicitly unknown inputs
}
```

Rules:

1. **One-off wins for the session** when `activeOneOffSession` exists (today
   or unfinished) — programme day is not this session.
2. **Schedule resolution** uses `buildAdaptiveWeekPlan`/`weekMoves`/skips plus
   week-override blueprint (`dayBlueprintForWeek`), never the raw base
   `program.days` when an override exists. A skipped slot resolves to
   `source: 'skipped'`, not to the base weekday session.
3. **Moved-away** resolves to rest with `flags.isMovedAway` and a pointer to
   the destination date — never to the original weekday's workout.
4. **A moved-in session** owns the date with its source slot/day and title.
5. **Week overrides** are authoritative for title, lifts, run/rest, activity
   and prescriptions; `hasPlan` gates must consult the effective blueprint
   (today `schedule/adaptive.js` still gates on base `program.days`).
6. **Completion/adaptation** come from `evaluateSessionCompletion` +
   `sessionAdaptations`/`returnAdjustments`/`sessionStatus`.
7. **No duplicate data:** it derives, never writes.

### B. `DayDisposition` (extend `js/brain/day-verdict.js`; keep existing
`dayVerdict` signature as a compatibility wrapper)

```js
resolveDayDisposition({
  effectiveDay, state, model, program, now, todayISO,
  readiness, risk, baseline, projectionInputs
})
// ->
{
  schema: 1,
  dateISO,
  mode: 'done' | 'in-progress' | 'one-off' | 'rest' | 'skipped'
      | 'deload' | 'recover' | 'ease-back' | 'train' | 'insufficient-evidence',
  headline, body, actionLabel,           // short, consequence-first copy
  tone: 'positive'|'neutral'|'caution'|'warning'|'recovery',
  reasons: [{ code, label, value, sourceOwner, confidence, ageDays }],
  confidence: 'high'|'moderate'|'low'|'none',
  session,                               // embedded EffectiveDay summary
  progressionPolicy: 'normal' | 'hold-planned-deload' | 'hold-applied-deload'
                   | 'hold-return' | 'hold-recovery' | 'hold-adapted'
                   | 'hold-uncomparable' | 'ask-starting-load',
  progressionReason: '...',              // when policy !== normal
  canProjectGain,
  allowedAdjustments: ['fit-time','move-date','swap-exercise','shorten','reduce-load','rest'],
  suppressed: boolean,                   // user dismissal
  evidenceBoundary: 'medical-not-diagnosis' | null
}
```

The **score owners stay unchanged in responsibility**: readiness still reports
recovery physiology; Hybrid Score still reports composite trends; risk still
reports fatigue signals. The disposition is the **only** module that turns
them plus context into "what to do today". Advice copy lives here (and in a
small copy table), not inside `readiness-scoring.js` or `coach-qa.js`.

### C. `ProgressionContext` (shared comparability object)

Build once per lift/occurrence and pass to logger, engine, adaptive evaluator,
recap and stall/insight:

```js
{
  exerciseId, storedNames,
  activationId, programId, weekKey, weekNumber, dayKey,
  prescription: { sets, low, high, effortTarget, style },
  setupId,
  equipmentProfile: { activeId, sessionId, comparable: boolean,
                      legacyUnstampedAccepted: true },
  adaptedSession: boolean, returnAdjusted: boolean,
  plannedSets, sourceSlot, effectiveDate
}
```

`exercisePerformanceHistory` already supports `setupId` and
`equipmentProfileId`; the fix is to pass the full context everywhere and add
one shared helper (`isComparableOccurrence(context, row)`) rather than
re-implementing filters. If the context is incomparable (different stamped gym,
different setup, different prescription, adapted sets), return a typed reason
(`environment-mismatch`, `setup-mismatch`, `prescription-mismatch`,
`adapted-session`, `return-adjustment`) with `action: hold`/`ask-starting-load`,
never a silent guess or a miss.

### D. `Recommendation` / `EvidenceEnvelope` (extend existing shapes)

```js
{
  severity, badge, headline, advice, sessionLabel, acwr, status, // existing
  dispositionMode, progressionPolicy,                          // new
  evidence: {
    reasons: [...],        // same reason objects as disposition
    confidence, unknowns,  // explicit unknown/stale/partial fields
    clears: '...'          // what would change this
  }
}
```

`generateRecommendation`, `buildMorningBriefing`, `answerCoachQuestion`,
`buildTodayCardModel`, `projectScore`, `updateCockpitCoaching`,
`composeMorningReminder` all accept/derive the same disposition instead of
recomputing. Existing return fields remain for compatibility; new optional
fields are additive.

## 7.3 Signal independence and non-compounding design

Every reason has a `signalGroup`:

| Group | Members | Max contribution to escalation |
|---|---|---|
| `load` | ACWR spike/elevated, TSB debt, readiness load component | **watch** max alone; never high without an independent non-load signal; ACWR and TSB count as one group vote |
| `readiness` | HRV/sleep/RHR/wellness composite, low readiness, readiness trend | high only with high confidence and either sustained/meaningful recovery evidence or another non-load group; single night/single signal is at most a nudge |
| `effort` | recent max RPEs / failures | watch; excluded from progression caution (circular feedback) |
| `performance` | repeated misses, e1RM trend | never risk escalation; progression policy only |
| `context` | deload, return, adaptation, schedule | never fatigue points; sets mode/progression hold precedence |
| `data-quality` | baseline building, stale, missing, conflicted | suppresses interpretation; never counted as bad/good |

**Penalty cap rule:** within a group take the highest-severity reason only; sum
across at most one `load` + one `readiness` + one `effort` for risk. A single
`load` spike contributes at most watch; high requires a corroborating group or
a high-confidence multi-signal readiness suppression. This preserves the
existing tested `recovery-context` exclusions (`highRpeStreak`, `scoreSlide`)
and prevents D-06 from escalating load alone.

**One hold rule for progression:** all hold reasons may apply, but the
displayed/primary reason follows fixed priority (deload → return → adapted →
recovery → environment/setup/prescription → missing evidence) and there is
never stacked automatic reduction. The existing evaluator already returns one
decision; the shared policy just decides which single reason is primary and
ensures no caller adds a second reduction (return plan, deload, recovery
signal) without explicit preview.

## 7.4 Confidence and missing-data contract

- `unknown` is a first-class value: no baseline → load is excluded, not zero;
  no sleep reading ≤2 days → sleep unrated; missing RIR → effort unrated;
  missing RPE/duration → unrated minutes, not load.
- `confidence` is derived from the *weakest required input* of the primary
  reason (e.g., baseline building = low/none; one readiness signal = low;
  load-only = low for recovery conclusions; repeated comparable evidence =
  moderate/high).
- The UI renders confidence with words ("limited signal", "building your
  baseline", "3 signals · high confidence"), never a bare precise score that
  looks more precise than the evidence.
- A recommendation's `reasons` names inputs, freshness and what would change
  it; internal ACWR/TSB numbers remain one tap deeper.

## 7.5 User preferences, overrides, dismissal, undo

Existing explicit user intent must win over generic coaching:

| Intent | Storage | Behaviour |
|---|---|---|
| Chosen schedule move/skip/shift | `weekSchedule`, `weekScheduleMeta` | EffectiveDay reflects it; no training mission on skipped/moved-away day; no missed penalty for skipped. |
| Retained programme change | `program.weekOverrides` / template | EffectiveDay/blueprint/prescription all read it. |
| Temporary/persistent environment | `week.equipmentByDay`, profile id | Progression/history comparability respects it. |
| Time adaptation | `week.sessionAdaptations` + set plan | Session shown as adapted; progression hold; no failure. |
| Return choice | `returnPlan` / `returnAdjustments` | Ease-back framing; deload not doubled; no illness inference. |
| Deload applied | `state.deloadApplied` / phase | Deload mode; progression hold. |
| Recovery-aware progression toggle | `settings.recoveryAwareProgression` | Off disables only progression caution bridge; readiness/risk still shown. |
| Overtraining acknowledgement | `overtrainingAck {sig,date}` | Suppresses the exact same risk signature; new/worse signature resurfaces. |
| **Recommendation dismissal (new, additive, opt-in)** | `recommendationDismissal {date, signature, reasonCode}` (derive signature from disposition reasons) | Hides the daily coaching voice for that exact disposition on that date; does **not** hide safety risk card, does not alter data; a new reason/signal or date shows again; Undo/clear available. This is a user choice, not a data change. |

No silent mutation: every programme/schedule/adaptation action keeps the Phase
3 preview → apply → snapshot/Undo contract. Undo is a first-class acceptance
criterion for every new mutation (4F goals, dismissal, 4E move/shorten).

## 7.6 Explainability and copy boundaries

- Copy is consequence-first and short; no mechanism jargon by default.
- Evidence objects power progressive disclosure ("Why today?", "What changed?",
  "What would change this?").
- Copy states **what** and **what to do**, not diagnoses. No "overtraining",
  "injury risk" or "detraining" as medical facts; say "load has dropped below
  your usual range" / "recent load is high relative to your baseline" / "your
  usual training load is unknown so we're building a baseline".
- Never infer illness from a break; return copy is choice-led.
- Deload/return/adapted sessions explain intent explicitly so the athlete
  understands why advice may be conservative.

## 7.7 Determinism, performance and offline

- One disposition per render: Home computes `EffectiveDay` + `DayDisposition`
  once and passes it to card, insight, evidence and (when composed) briefing;
  cockpit recomputes only when its own inputs change (or accepts the shared
  model); analytics/notifications call the same pure functions.
- Memoize heavy derived values by an input signature where useful
  (`state.loadMetrics` already memoised); never persist derived verdicts.
- All date logic uses explicit `todayISO`; no `Date.now()` inside pure models;
  deterministic sorting; stable reason codes; golden JSON snapshots for
  regression.
- No network; lazy-load large Phase 3 sheets (see performance doc) so daily
  startup does not pay for unused UI.

## 7.8 Migration and compatibility plan

1. Add `EffectiveDay` + `DayDisposition` pure modules with unit tests; keep
   `dayVerdict` and existing signatures working.
2. Switch consumers one at a time behind the same derived object:
   recommendation → briefing → today card → coach-qa → projectScore →
   notifications → workout cockpit.
3. Add an additive `evidence.reasons` shape while keeping existing fields.
4. Replace duplicate deload helpers with `resolveProgramPhase` / shared
   `isDeload` helper; update tests.
5. Pass `ProgressionContext` to engine/adaptive/recap/insight; keep old call
   signatures compatible via defaults (utils).
6. Add 4F goal model and 4E event model only with import validation,
   backup/restore, export, collection tests and demo fixtures.
7. No schema version bump for derived-only changes (4B–4D); any persisted
   addition (goals/events/dismissal) gets its own additive schema note and
   validation.
