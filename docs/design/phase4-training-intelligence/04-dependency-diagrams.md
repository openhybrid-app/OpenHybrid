# 04 — Recommendation dependency diagrams

These diagrams show the **0.38.0 implementation** (what actually runs) and the
proposed unified path. They are conceptual; exact function names are in
[`03-calculation-ownership-map.md`](03-calculation-ownership-map.md).

## 4.1 Today's coaching — current 0.38.0 (fragmented precedence)

```mermaid
flowchart TD
  S[appState] --> DM[computeDashboardModel]
  DM --> RS[buildReadinessSnapshot<br/>(HRV, sleep, RHR, wellness, load baseline)]
  DM --> REC[generateRecommendation<br/>ACWR / TSB / recent RPEs]
  DM --> HS[computeHybridScore]
  DM --> Sched[scheduledDayForDate / weekMoves]
  DM --> OR[assessOvertrainingRisk]
  Sched --> H[home.js homeDay]
  H --> DM
  H --> BRIEF[buildMorningBriefing<br/>mission + coach + deload note]
  H --> CARD[buildTodayCardModel<br/>rest/ready/done + guidance]
  REC --> CARD
  REC --> COCKPIT[updateCockpitCoaching]
  REC --> NOTIF[reminderDecision + composeMorningReminder]
  RS --> BRIEF
  HS --> BRIEF
  REC --> EVID[buildCoachEvidence]
  EVID --> CARD
  REC --> QA[answerCoachQuestion]
  OR --> QA
  HS --> QA
  DV[dayVerdict<br/>NO PRODUCTION CONSUMER] -.->|dead| BRIEF
  DV -.-> CARD
  DV -.-> REC
  classDef dead fill:#3a2020,stroke:#b55,color:#fdd;
  class DV dead
```

Observations:

- Every output branch (`mission`, `card.guidance`, `recommendation.advice`,
  `coach-qa`, `notifications`) separately interprets readiness/load/session.
- `scheduledDayForDate` is consulted for moves in some paths, but **not** for
  skipped or week-override state; recommendation receives `homeDay`, which
  falls back to the weekday blueprint (E1/E2/E6).
- `dayVerdict` is isolated from every branch (C1).

## 4.2 Today's coaching — proposed 4B

```mermaid
flowchart TD
  S[appState] --> EFF[EffectiveDay resolver<br/>date + programme + schedule + week overrides + one-off]
  S --> LOAD[load baseline + stored EWMA]
  S --> RS[readiness snapshot]
  S --> RISK[risk assessment]
  RS --> VERDICT[dayVerdict / DayDisposition<br/>ONE owner]
  RISK --> VERDICT
  EFF --> VERDICT
  LOAD --> VERDICT
  HSCORE[Hybrid Score snapshot] --> VERDICT
  VERDICT --> REC1[recommendation generator]
  VERDICT --> BRIEF1[mission + briefing + push text]
  VERDICT --> CARD1[Today card state/guidance]
  VERDICT --> QA1[coach-qa]
  VERDICT --> PROJ1[projection gate]
  VERDICT --> PROG1[progression hold context]
  REC1 --> CARD1
  REC1 --> EVID1[evidence envelope]
  EVID1 --> BRIEF1
  EVID1 --> CARD1
```

Key change: **`DayDisposition` is computed once** from explicit feature modules
(planned/schedule, deload phase, readiness, risk, return, adaptation, one-off,
Hybrid Score projection gate) and passed down. Consumers format; they do not
re-decide. The exact precedence is in
[`08-recommendation-precedence-matrix.md`](08-recommendation-precedence-matrix.md).

## 4.3 Load / readiness / risk signal flow and overlap

```mermaid
flowchart LR
  SLOTS[dated slots: numeric, archived, one-off, runSessions, manual] --> DTL[dailyLoadBreakdownTimeline]
  DTL --> BASE[buildLoadBaselineEvidence]
  DTL --> EWMA[recomputeLoadMetrics → state.loadMetrics ATL/CTL]
  GW[Garmin daily] --> HS[health-sources merged]
  HC[Health Connect] --> HS
  WL[wellnessLog] --> RD[readiness snapshot]
  HS --> RD
  EWMA -->|if baseline sufficient| RD
  BASE -->|gate| RD
  RD --> RISK[assessOvertrainingRisk]
  EWMA --> RISK
  RPES[gymRpe / run rpe] --> RISK
  SLEEP_HC[healthConnect.sleep only] --> RISK
  HIST[hybridScore.history] --> RISK
  RISK --> RC[recoverySignalForState<br/>ignores highRpeStreak + scoreSlide]
  RC --> PROG[progression hold]
  RD --> RC
  EWMA --> HY[Hybrid Score load pillar]
  DTL --> HB[hybrid-balance / hybrid-load]
  SLEEP_HC -.->|defect D2: missing Garmin sleep| RISK
  RD -.->|load component may overlap| RISK
  classDef defect fill:#3a2020,stroke:#b55,color:#fdd;
  class SLEEP_HC defect
```

Overlap risks that must be designed for, not ignored:

- `acwrSpike/Elevated`, `deepFatigue` and the readiness `load` component all
  derive from one sRPE timeline. Current weights can reach "high" from load
  alone (D3).
- `recoverySignalForState` deliberately excludes only `highRpeStreak` and
  `scoreSlide`; it still receives load and readiness signals, so load can be
  counted in readiness and again in risk. The exclusion list is justified and
  must remain; the remaining overlap should be capped (see 07/08).
- Sleep completeness in `coach-evidence` and sleep debt in `risk` bypass the
  merged provider (D2).

## 4.4 Progression evaluation — current

```mermaid
flowchart TD
  PROG[programme + weeklyVolModifiers + weekOverrides] --> TARGET[liftTarget / week modifier]
  WK[week.lifts, liftMeta, sessionStatus] --> CONV[completion-policy / set facts]
  HIST[exercisePerformanceHistory] --> COMP
  TARGET --> COMP[comparability: identity, setup, prescription, sets, load mode]
  ENV[equipmentProfileId stamps] -.->|not passed E4| COMP
  EH[exercise-history filters optional equipmentProfileId] -.->|only logger uses it| LOGGER[logger previous values]
  COMP --> TI1[evaluateProgressionDecision<br/>barbell TI1]
  COMP --> ADP[evaluateAdaptiveProgression<br/>other lifts]
  DELOAD[isPlannedDeloadLabel<br/>leading Deload only] --> TI1
  DELOAD --> ADP
  PHASE[resolveProgramPhase<br/>deload flag + label + deloadApplied] -.->|not shared E5| DELOAD
  RECSIG[recoverySignalForState] --> TI1
  RECSIG --> ADP
  TI1 --> OUT[decision + rationale + confidence]
  ADP --> OUT
  OUT --> COCKPIT[cockpit / logger]
  OUT --> RECAP[recap receipt]
  OUT --> INSIGHT[Home strength insight / stall list]
```

## 4.5 Phase 3 interaction boundaries (what coaching still misses)

```mermaid
flowchart LR
  subgraph Scheduling
    MOVE[moved day] --> WS[weekSchedule + meta]
    SKIP[skipped occurrence] --> WS
    ROT[rotating/flexible prefs] --> ADP_SCHED[buildAdaptiveWeekPlan]
    WEEKOV[weekOverrides retained] --> BP[dayBlueprintForWeek]
  end
  subgraph Session
    TIME[time adaptation] --> SA[sessionAdaptations + plannedSets]
    RETURN[return plan] --> RA[returnAdjustments]
    ENVSW[temporary gym] --> STAMP[equipmentProfileId on sets]
    SUB[substitution] --> LM[liftMeta origin/replaces]
    ONEOFF[one-off session] --> OW[weeks session:*]
  end
  WS --> WEEKRES[scheduledDayForDate / weekMoves]
  WS --> ADAPTIVE[buildAdaptiveWeekPlan]
  WEEKOV --> ENGINE[engine / schedule blueprint]
  WEEKOV -.->|ignored E6| HOME[Home rec / briefing / today card]
  WEEKRES --> HOME
  WEEKRES --> WR[weekly-review]
  SA --> COMP[completion-policy]
  RA --> COMP
  STAMP --> HIST[exercise history]
  HIST -.->|not filtered E4| ENGINE
  COMP --> ENGINE
  ADP_SCHED -.->|only explicit overrides reach Home| HOME
```

## 4.6 Signal independence map (for precedence and penalty caps)

| Signal group | Underlying data | Can it alone justify a high-severity "back off"? | Multiple signals from this group |
|---|---|---|---|
| Load group | sRPE timeline → ATL, CTL, TSB, ACWR | **No** — descriptive load-management cue only | Count once for escalation weight; do not sum ACWR + TSB + readiness load as independent |
| Readiness group (non-load) | Sleep, HRV, RHR, wellness | Only with high confidence and sustained/meaningful evidence | Cap to one escalation step unless combined with load or performance |
| Effort group | session RPE/set RIR, failure flags | No | `highRpeStreak` excluded from progression caution; still useful on Home risk |
| Schedule/context group | deload phase, return plan, adaptation, moved/skipped | Not a fatigue signal; sets intent | Precedence/context only; never generates a penalty |
| Performance group | e1RM, reps at load, repeated misses | No (progression decision, not risk) | Separate from risk; do not double-penalize load |
| Subjective check-in | wellness | No | Prompt/context, never a diagnosis |
