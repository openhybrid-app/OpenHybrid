# 08 — Recommendation precedence matrix

This is the proposed deterministic precedence for `DayDisposition` (4B),
preserving the useful ordering in the existing `dayVerdict` while making every
case explicit. Evaluate **top → bottom; primary mode is the first matching
row**. Constraints (progression policy, confidence, safety) are computed
independently and merged; a later constraint never overrides an earlier
higher-precedence mode.

## 8.1 Primary mode precedence

| Rank | Condition | Primary mode | Required copy / behaviour | Progression policy |
|---:|---|---|---|---|
| 1 | Explicit recommendation dismissal for this date + exact disposition signature | prior mode retained but `suppressed: true` | Hide the daily coaching voice; safety card/evidence remain reachable; new signature or new date resurfaces. | unchanged |
| 2 | Session completed today (or one-off completed) | `done` | Acknowledge work; recovery framing; no "push"/extra session; `canProjectGain=false`; deload/return notes may append. | normal for next session |
| 3 | Active/unfinished session today (programme or one-off) | `in-progress` / `one-off` | Resume/continue; do not start a new plan; one-off is labelled separate from programme. | hold until finished |
| 4 | Active one-off session with no programme session | `one-off` | Show one-off identity; no programme-day advice; progression for programme unaffected. | programme unchanged |
| 5 | Planned rest day (effective day is rest) | `rest` | Recovery framing; check-in primary on Home; `canProjectGain=false`; mention next planned session if any. | normal |
| 6 | Session moved away from today | `rest` (moved-away) | Say where it moved; rest guidance; never quote the moved session's training advice; `canProjectGain=false`. | normal |
| 7 | Session skipped for this occurrence | `skipped` | "Skipped for this week — not a missed session"; no training mission; no missed penalty/progression advance; optional restore via schedule. | unchanged |
| 8 | Planned deload or `deloadApplied` for the week | `deload` | "Deload week — keep it light"; lighter prescription; no push; no stall list; progression hold. | `hold-planned-deload` / `hold-applied-deload` |
| 9 | Session adapted to time (shortened) | `train` (adapted) | Show adapted notice; complete adapted work; no expectation to catch up; no failure. | `hold-adapted` |
| 10 | Active return plan / ease-back (`returnAdjustments` or return stage at destination) | `ease-back` | Ease-back framing; reduced suggestion/volume; no illness inference; deload wins at rank 8 (no double reduction). | `hold-return` (or `ask-starting-load` for restart) |
| 11 | High fatigue / risk reached via independent signals (see cap rule) | `recover` | Suggest reducing/shortening/rest as an **optional preview**; never auto-rewrite; if deload/rest already, stay in that mode with fatigue advice appended. | `hold-recovery` |
| 12 | High-confidence readiness `<40` (with independent support) | `recover` | Keep easy/Zone 2 if run, lighter/reduced volume suggestion as optional; no PR push. | `hold-recovery` |
| 13 | Active week override changes today to rest/lifts (resolved in EffectiveDay) | handled by 5/6/7/10/11 as applicable | Never read base template; effective blueprint owns title/kind/lifts. | follows effective session |
| 14 | Baseline/history insufficient for load interpretation | `train` with `insufficient-evidence` context | "Building your baseline — train as planned; keep logging"; never detraining/ramp-up/strained; no load-based advice. | normal / `hold-missing-evidence` for progression |
| 15 | Normal training day with stable/low-risk signals | `train` | "Follow your plan today"; concise reason; optional adjustments. | normal |
| 16 | Normal training day, high-confidence strong readiness ≥85 | `train` (strong) | At most "You're recovered — follow the plan; push only if it feels right" — never a mandatory push, never overrides deload/rest/return/adaptation; never creates extra work. | normal (exercise-level evidence still decides load) |
| — | No programme / no session scheduled | `rest`/`no-plan` | Honest no-plan state; choose plan or start empty/quick workout. | n/a |

Notes:

- "Strong readiness" is **not** a mode that beats rank 8/10; it only adjusts
  copy within rank 15/16. This directly fixes B1/B2.
- Completion / one-off / rest / skipped always beat readiness; a skipped
  session is not a missed session.
- Deload beats return adjustment; copy notes "deload already covers this week"
  (no double reduction), matching the existing return analysis.
- In-progress/unfinished sessions do not get a second training recommendation.
- "Today's session" is always the `EffectiveDay` session; base programme day
  text is never used when a week override, move, skip or one-off exists.

## 8.2 Constraint layers (always merged, never mode-changing)

| Layer | Condition | Effect |
|---|---|---|
| Load baseline | `baseline.sufficient === false` | Suppress all ACWR/TSB/detraining advice; confidence on load reasons = none; show building-baseline copy. |
| Missing / stale health data | No reading ≤ max age (sleep/HRV/RHR 2 days; wellness today) | Exclude that signal; no inference; display "unknown"/"limited" not a zero or poor score. |
| Provider conflict | Garmin vs HC disagreement beyond tolerance | Use configured priority but flag conflict; confidence lowered; recovery UI names it. |
| Recovery-aware progression setting off | `settings.recoveryAwareProgression === false` | Do not apply `hold-recovery` to progression from the recovery bridge; readiness and risk warnings still appear. |
| Planned deload | `phase.isDeload` | Progression hold; suppress stall list/insight push; readiness does not cancel. |
| Compression of load signals | ACWR + TSB both from load group | Count once; cap at watch without non-load corroboration. |
| Single short sleep night | Only one night below threshold | Never a plan rewrite; at most a gentle nudge / context note; require sustained debt for risk signal. |
| Return plan + deload | Both active | No double weight/set reduction; deload mode; progression hold; return choice remains optional. |
| Temporary environment | Session uses another gym profile | History comparison shows legacy/unstamped compatible only or asks starting load; no cross-gym suggestion. |
| Adapted session | `sessionAdaptations`/`returnAdjustments` reduces sets | No failure/missed label; progression hold with explicit adapted rationale. |
| Exercise substitution | `origin`/`replaces` | No auto load transfer; own history/ask starting load; programme progression unaffected until comparable session. |
| Dismissal | Exact signature dismissed today | Suppress daily voice only; safety/escalation card and underlying data stay; new signature resurfaces. |

## 8.3 Interaction resolution examples

| Situation | Primary mode | Progression policy | What the athlete sees |
|---|---|---|---|
| Deload week, high readiness (92), gym day | `deload` | `hold-planned-deload` | "Deload week — keep it light." No push anywhere (briefing, coach-qa, card). |
| Deload week, rest day | `rest` (isDeload true) | `hold-planned-deload` | Rest guidance; deload note. |
| Deload week, 5-day missed session | `deload` or `rest` | hold | No missed-session coaching; deload explanation; missed action neutral. |
| Applied deload on a build week label | `deload` | `hold-applied-deload` | Deload copy; progression guard suppresses next-slot suggestions until week ends. |
| Moved-away Thursday, today Thursday | `rest` moved-away | normal | "Upper Strength moved to Friday. Today is rest." No training advice. |
| Moved-in Friday session logged today | session done | normal | Acknowledge moved session; log under correct day identity; no duplicate. |
| Skipped Thursday | `skipped` | unchanged | "Skipped for this week — not a missed session." Card rest/skipped; no completion demand. |
| Week override turns today to rest | `rest` | normal | Rest card; no base-template workout; weekly review agrees. |
| Week override changes today's title/lifts | `train`/`rest` per override | normal | Effective title/lifts everywhere including briefing/today card. |
| Insufficient baseline + 2 RPEs | `train` insufficient-evidence | normal / hold missing | "Building your baseline — train as planned and keep logging." Never Detraining/ramp-up. |
| Poor sleep one night, otherwise normal | `train` | normal | "Follow the plan. Last night's sleep was short — reassess during warm-up." No programme rewrite. |
| Three short nights (Garmin) + low readiness | `recover` only if independent/high-confidence | `hold-recovery` | Recovery suggestion; sleep-debt signal reads merged source. |
| Load spike + TSB debt, no sleep/RPE issues | `train` (watch) with load caution? | `hold` only if risk watch? see 8.4 | "Recent load is well above your usual range — keep today at plan." Optional reduce preview. Never "Overtraining risk". |
| High RPE streak only | `train` | **normal** (recovery-context ignores) | Evidence note on Home risk card only; progression not held. |
| Return after 22 days, high readiness | `ease-back` | `hold-return` | "Ease back in — reduced loads this session." No push. |
| Return after 60 days | `ease-back` / restart | `ask-starting-load` | Choose starting load; no false PR. |
| Time-adapted 20-min session, all sets complete | done / train adapted | `hold-adapted` | "Adapted session — progression held by design." No failed target. |
| Substitution performed | done | `hold-uncomparable` for swapped lift | Own history/starting load only; no source load transfer. |
| Temporary gym with different machine | train | `ask-starting-load` / hold uncomparable | No cross-gym load suggestion; logger previous values may be empty. |
| New profile no history | train | `ask-starting-load`/baseline | "First time — today sets your baseline"; no push. |
| Overtraining risk acknowledged | mode retained | unchanged | Same signature hidden; new/worse signal set resurfaces. |
| User dismissed recommendation today | suppressed | unchanged | No daily voice; safety card remains; new signature resurfaces. |
| Event in 2 days (taper, 4E) | `deload`/taper if programmed; otherwise `train` with event context | normal | Optional "Event in 2 days — keep this session easy" preview; never automatic rewrite; no invented interference. |

## 8.4 Risk / penalty precedence (proposed cap)

```
loadSignals = [acwrSpike, acwrElevated, deepFatigue, readinessLoadComponent]
  -> one GROUP vote: none | watch | (high only if non-load corroboration)
readinessSignals = [lowReadiness, readinessDip, sustainedSleepDebt, HRVsuppressed]
  -> high only with high confidence + (sustained or 2 signals)
effortSignals = [highRpeStreak] -> watch only; never progression hold
context = deload/return/adaptation -> progression hold reason only
```

Thresholds remain visible/tunable in `risk.js`; the cap changes only the
**maximum** claim a single group can make, not the detailed list shown in
Evidence. Existing tests that expect ACWR+TSB = high will be updated with
explicit owner approval because the current test encodes the defect (D-06).

## 8.5 Precedence acceptance rules (testable)

1. For every combination of context flags, exactly one primary mode is returned.
2. No rule produces "push" when mode ∈ {`done`, `rest`, `skipped`, `deload`,
   `ease-back`, `recover`, `in-progress`, `one-off`}.
3. `baseline.sufficient === false` always produces no load-based action/copy,
   regardless of `recentRpes`.
4. Deload always yields `progressionPolicy` starting with `hold-`.
5. Skipped/moved-away days never produce a training mission or progression
   change, and never increment missed-session penalties.
6. Same input → same disposition, reasons and copy (golden fixtures).
7. Disposition never mutates state; only explicit user actions do.
