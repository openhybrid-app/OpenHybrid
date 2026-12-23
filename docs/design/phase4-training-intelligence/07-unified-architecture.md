# 07 — Unified coaching architecture

## 7.1 Design goals and constraints

- **One effective day, one coherent coaching decision, many truthful
  presentations.** Surfaces may phrase differently for their context, but must
  communicate compatible decisions about the same resolved sessions.
- **Separate concerns explicitly:** calendar-day resolution, individual session
  state, programme context, coaching constraints, presentation/dismissal.
  A single flat precedence list cannot correctly express multi-session days.
- **Preserve local-first, deterministic, offline operation.** Pure functions of
  `(appState, programme, date, context)`; no network, AI service, permission,
  clock dependency inside models (pass `todayISO`/`now`), no random ordering.
- **Reuse existing owners.** `schedule/week`, `schedule/adaptive`,
  `programs/week-overrides`, `programs/phase`, `completion-policy`,
  `session-status`, `one-off-session`, `time-adaptation`, `return-to-training`,
  `readiness`, `risk`, `training-load`, `recovery-context`, `engine`,
  `adaptive-progression`, `weekly-aggregate`, `hybrid-score`.
- **Additive schema only.** Derived objects are never persisted. Recommendation
  dismissal is a presentation decision for later implementation; it does not
  modify state of programmes/progression/availability. Any future persisted
  fields require validation, backup/restore, export/import, migration and demo
  tests.
- **Advisory coaching.** Recommendations never automatically rewrite, move,
  shorten, cancel or advance a workout. Existing Preview/Apply/Undo remains
  the only mutation path, initiated by the athlete.

## 7.2 Layered derived models

```
Layer 1  EffectiveDay / EffectiveSession[]   — calendar-date resolution (pure, read-only)
Layer 2  ProgrammeContext                    — activation, week, phase, rotation, deload, return
Layer 3  CoachingConstraints                 — evidence-gated recovery/load/risk/adaptation limits
Layer 4  DayDisposition / CoachingDecision   — focus session, next action, advice
Layer 5  Presentation                        — copy, cards, notifications, dismissal suppression
```

### Layer 1 — `EffectiveDay` and `EffectiveSession[]` (new pure resolver)

A calendar date can hold **zero, one or multiple sessions/activities**. Do not
reduce a day to a single boolean before resolving it.

```js
resolveEffectiveDay({ state, program, dateISO, days, todayISO })
// ->
{
  dateISO, weekday, weekStartISO,
  programmeContext: { activationId, programId, weekNumber, weekStartISO,
                      phase, isDeload, returnContext, rotationAssignment },
  items: EffectiveSession[],          // ordered deterministically
  restInfo: {
    isRest: boolean,                  // no active/planned training item remains
    movedAway: [{ slot, toDate, title }],
    skipped: [{ slot, title }],
    notes: [...]
  },
  historical: boolean,                // dateISO < todayISO
  unknown: [...]
}
```

`EffectiveSession` represents one real session/activity on that date:

```js
{
  id, sessionKey, weekKey, day, source:
    'programme' | 'week-override' | 'moved-in' | 'moved-away' | 'skipped'
    | 'one-off' | 'carryover' | 'activity-only',
  identity: { activationId, programId, programSessionId, oneOffKey, slotDay },
  dateISO, originDateISO, carryover: boolean,
  blueprint, kind,                    // classifyPlannedSession on effective blueprint
  title, lifts, runInfo,
  state: 'planned' | 'in_progress' | 'unfinished_carryover' | 'completed'
       | 'skipped' | 'moved_away' | 'rest',
  completion,                         // evaluateSessionCompletion authoritative
  fields: { adapted, adaptationKind, returnAdjusted, equipmentProfileId,
            subtle metadata from existing owners },
  schedule: { moved, movedFrom, movedTo, fixed, fixedReason }
}
```

Resolution rules (read-only, deterministic):

1. **Programme context first:** determine the programme/activation that owns the
   date using existing activation timeline/anchors (`programWeekStartISO`,
   `weekStartedAt`, activation records, stamped slots). Never use today's
   `currentWeek` to interpret a historical date. Historical dates resolve the
   activation/programme that actually owned that slot/date.
2. **Week context:** the programme week is derived from the activation anchor
   and stamp, not `display weekStartDay`/calendar week alone. Week boundaries
   follow programme weeks (`programWeekStartISO` / stamped dates), so calendar
   week rollover and programme week rollover are separate. Rotation
   (`rotatedSlotDates`/schedule prefs) is evaluated **per programme week**.
3. **Explicit persisted schedule choices win over defaults:** valid stamped
   moves/postpones/skips for that programme week are applied; stale stamps from
   another activation/programme are ignored (existing
   `scheduleStampMatches`). A skipped slot resolves to skipped metadata, not
   the base weekday session. A move targeting this date resolves as moved-in;
   a move away resolves as moved-away/rest for the source. Neither is
   inferred from weekday alone.
4. **Effective blueprint:** `dayBlueprintForWeek(program, weekNumber, day)`
   overrides the base template for title, lifts, run/activity/rest and
   prescriptions. `hasPlan`/session classification must test the effective
   blueprint, not the raw base day.
5. **One-off sessions:** active/persisted one-off week records keyed by their
   local date/day are appended as their own `EffectiveSession` items
   (`source:'one-off'`). A one-off is not a programme day and never alters
   programme progression/history. An unfinished one-off remains its own item;
   it does not erase an unfinished programme session.
6. **Carryover:** a session whose stored date/origin is earlier than `dateISO`
   and is not finished is a `carryover` item on the current calendar day when
   relevant, retaining its original `originDateISO`/week/day identity. It is
   never relabelled as today's completed planned session. Today's own planned
   items remain separately resolved.
7. **Completed history/activity records:** logged strength slots and
   non-walk runs/imported/manual activities on the date are factual items
   (`completed` or attached recording context). Deduplicate by canonical
   activity/session identity (`weekly-aggregate`, activities model); two
   genuinely distinct activities remain two items. Imported strength paired
   with a native session is one session with source context, not two loads.
8. **Adapted/return metadata:** `sessionAdaptations`, `returnAdjustments`,
   `plannedSets`, `sessionStatus`, `sessionSummary` are read through existing
   completion/session owners and carried in `fields`; never re-inferred from
   set counts alone.
9. **Deload/return context:** read from programme/week context and
   `resolveProgramPhase` (canonical). These are day/programme constraints, not
   per-session states; planned deload and applied deload are both represented.
10. **No writes.** The resolver never mutates weeks, schedules, programme,
    plans or history.

### Layer 2 — `ProgrammeContext`

- Activation/programme identity effective for the date.
- Programme week number, week start, phase/deload from
  **`resolveProgramPhase`** (single deload truth: standard label, explicit
  `deload: true`, custom label via classifier, `state.deloadApplied`,
  week-specific modifier). Conditional labels like "Deload if…" never trigger.
- Rotation/flexible schedule assignment for that programme week and fixed run
  anchors.
- Return-to-training effective stage/plan/return adjustments (from existing
  `return-to-training.js`, `PROGRESSION_RETURN`).
- Equipment environment per session (stamp/profile), overrides and applied
  changes; these feed progression comparability separately (4C).

### Layer 3 — `CoachingConstraints`

Constraints are independent computed facts, not a competing precedence list:

```js
{
  baseline: { sufficient, status, ... },
  readiness: { hasData, score, confidence, inputs, excluded, stale, ... },
  risk: { level, signals, groups, ... },        // grouped to prevent double count
  recoveryProgressionSignal,                     // watch/high/null after exclusions
  progressionPolicy: [reasons ordered],          // deload > return > adapted > recovery > comparability > evidence
  fatigueCaution: boolean,
  unknown: [...]
}
```

- Missing/baseline-building load: `loadAvailable=false` — ACWR/TSB/detraining
  advice is not computed or shown as a conclusion. Recent RPEs may remain
  visible as RPE context, never converted into a load conclusion.
- Signal-group caps (as proposed in 4D): load signals count as one group and
  cannot alone escalate to high; a single short night is never a programme
  rewrite; `highRpeStreak`/`scoreSlide` stay excluded from progression.
- **No automatic mutation:** constraints only inform advice/rationales and
  immediate future progression guards; they never modify today's workout
  availability.

### Layer 4 — `DayDisposition` / `CoachingDecision`

Computed from Layers 1–3. It selects the **focus session / next action** and
explains the day; it does not create/modify sessions.

```js
{
  schema: 1,
  dateISO,
  historical: boolean,                     // true => no today's recommendation
  focusSessionId: string|null,             // active/next item chosen deterministically
  nextAction: 'resume' | 'start' | 'continue' | 'finish-earlier' | 'rest'
            | 'review-completed' | 'resolve-carryover' | 'preview-only' | 'none',
  daySummary: {
    completedCount, activeCount, plannedRemainingCount, skippedCount,
    movedAwayCount, hasCompletedWork, allRelevantSessionsComplete
  },
  coachingMode: 'train' | 'deload' | 'recover' | 'ease-back' | 'done'
              | 'rest' | 'in-progress' | 'one-off' | 'historical'
              | 'insufficient-evidence',
  adviceClass: 'follow-plan' | 'keep-light' | 'ease-back' | 'rest'
             | 'recover-optional' | 'completed' | 'resume'
             | 'baseline-building' | 'historical' | 'none',
  reasons: [{ code, label, value, sourceOwner, confidence, ageDays, group }],
  confidence: 'high' | 'moderate' | 'low' | 'none',
  presentationSuppression: { dismissed: false, signature: null }, // applied in Layer 5 only
  allowedAdjustments: ['fit-time','move-date','swap-exercise','shorten','reduce-load','rest'],
  progressionPolicy, progressionReason
}
```

The disposition owns actionable daily advice; it must not own or alter session
identity, completion state, prescription or next workout availability.

### Layer 5 — Presentation and dismissal

- Consumers format the same disposition into Home, Today card, briefing,
  notification, coach answer, cockpit status, weekly review and insights.
  Wording may differ by surface context but decisions must be compatible
  (same focus/action, same deload/rest/ease-back/historical status, no
  surface contradicts another).
- **Recommendation dismissal is presentation-only and applied after computing
  the underlying recommendation.** A dismissal filters/annotates display of the
  daily recommendation voice for that date/signature. It never changes the
  recommendation calculation, progression policy, programme/week state,
  workout availability, session state or stored training data. It must not hide
  safety/fatigue warnings or data. It is not persisted in Phase 4B; its design
  is approved for later implementation.
- Readiness, Hybrid Score and risk owners remain calculation owners and may
  show their own evidence/metrics; they do not issue independent daily action
  commands ("push", "PR attempt") outside the disposition.

## 7.3 Separating the six required dimensions

| Dimension | What it owns | What it must not decide |
|---|---|---|
| **Calendar-day resolution** | Which sessions/activities exist on a date, their origin/date/week, moved/skipped/rest facts | Training advice or readiness-based changes |
| **Individual session state** | Per-session lifecycle/completion/adaptation for each item (multiple per day) | Programme phase or global readiness |
| **Programme context** | Activation, week, rotation, phase/deload, return restrictions, week overrides | Whether the athlete feels recovered or which single session to focus |
| **Coaching constraints** | Evidence-gated readiness, load/baseline, risk, recovery signal, confidence/unknowns | Session existence, programme edits, automatic reductions |
| **Coaching decision** | Focus/next action, compatible advice class, reasons, progression policy | Session identity/completion; persisted programme/schedule |
| **Presentation/dismissal** | Surface copy, progressive disclosure, display suppression | Underlying calculation, progression, availability, data |

## 7.4 Overlapping-condition resolution summary

Detailed cases are in [`08-recommendation-precedence-matrix.md`](08-recommendation-precedence-matrix.md)
§8.3. Key semantics:

- **Multi-session days are first-class.** Each item is resolved independently;
  `focusSessionId` is chosen deterministically:
  1. in-progress/unfinished carryover session (existing active context first);
  2. active one-off over a planned programme session? No — both remain items;
     user's explicit active session (`activeStrengthSessionKey`) owns the
     active focus when it is `in_progress`; an unfinished programmed session is
     still visible as unfinished and is not marked done;
  3. next unfinished planned item for today ordered by its scheduled
     session order/time;
  4. otherwise completed review or rest.
- A completed morning run does not hide an active afternoon strength session;
  a completed strength session does not mark a planned evening run done.
- A completed one-off is history; an unfinished programmed session stays due
  and is not suppressed by the one-off (and vice versa: an active one-off owns
  focus without marking the programme session done).
- Multiple completed activities on a date are all recorded/deduplicated; the
  day is `done` only when no relevant planned/active work remains.
- A session crossing midnight is `carryover` with its original date identity;
  it never counts as today's completed planned session and does not create a
  duplicate today.
- Moved-away/skipped plus ordinary rest both mean no training item; copy
  distinguishes moved destination vs skipped-not-missed; no missed penalty.
- Moved-in session on a date whose original weekday slot moved away is resolved
  from the item list, not a weekday moved-away boolean, so it is trained.
- Deload + return adjustment + time adaptation keeps all flags; deload
  prescription applies once, return reduction is not duplicated, time
  adaptation only trims via its existing preview/apply; progression hold
  reason priority is deload → return → adapted → recovery; day mode `deload`
  with combined context notes.
- High fatigue during an active session: focus remains `in-progress`; fatigue
  caution is appended as advice (keep remainder comfortable/finish early if
  needed); no automatic stop/cancel/reduce; safety card remains; future
  progression hold applies.
- Historical dates: `historical:true`; resolve what happened/effective blueprint
  at that time; no today's recommendation, readiness/load action, projection or
  dismissal. Future dates: schedule preview only; no current readiness advice.
- Rotation/week boundaries: resolve per programme week from activation anchor;
  explicit stamped move/skip wins over rotation; stale/prior activation
  overrides ignored; calendar week-start display preference never changes
  programme week.
- Explicit user choices/overrides: persisted in their existing owners; they
  define facts (moved, skipped, applied deload, returned, adapted,
  environment) and coaching respects them. Coach advice never undoes them.

## 7.5 Confidence, missing data and evidence envelope

- Unknown is first-class: no baseline → load excluded; no recent sleep/HRV/RHR
  → excluded/unrated; missing RIR → unknown; missing RPE/duration → unrated
  minutes, not zero.
- Confidence derives from the weakest required input of the primary reason;
  no high confidence from one signal or baseline-building data.
- Recommendation evidence includes `reasons[]` (code, label, value, source
  owner, confidence, ageDays, signal group), `unknowns[]`, and `clears`.
- Internal numbers (ACWR/TSB) live in detailed evidence, not primary copy.

## 7.6 Determinism, performance and migration

- One disposition per render; share derived `EffectiveDay`/readiness/model
  within Home/cockpit/notification paths; pure functions accept injected
  `todayISO`.
- No derived-state store; no writes on read/evaluation.
- Existing public exports (`dayVerdict`, `generateRecommendation`,
  `buildMorningBriefing`, `answerCoachQuestion`, `buildTodayCardModel`) keep
  compatible shapes while adding/consuming disposition fields; migrate
  consumers one at a time.
- Consolidate deload detection on `resolveProgramPhase`; remove duplicate label
  regexes only after tests cover all variants.
