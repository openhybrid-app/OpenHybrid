# 08 — Recommendation precedence and overlap resolution

## 8.1 Five-stage evaluation (no single flat first-match list)

A hybrid day may contain several sessions/activities. Resolve in order:

1. **Calendar-day resolution** (`EffectiveDay`): which sessions/activities
   exist on the date, their identity/origin, effective week override, rotation,
   persisted schedule moves/skips, one-offs, completion, adaptations/returns.
2. **Individual session state** for each item: planned, in-progress,
   unfinished/carryover, completed, skipped, moved-away.
3. **Programme context**: activation, programme week/boundary, phase/deload
   (`resolveProgramPhase`), return restriction/adjustment, rotation, fixed
   anchors, equipment.
4. **Coaching constraints**: baseline gate, readiness evidence/confidence,
   risk grouped signals, recovery progression signal, unknowns; advisory only.
5. **Coaching decision + presentation**: choose `focusSessionId`/`nextAction`,
   derive `coachingMode`/`adviceClass`, reasons and `progressionPolicy`; then
   presentation applies copy/display suppression (dismissal) **after**
   calculation.

Session identity, programme context and progression constraints are computed
separately; `coachingMode` never mutates them.

## 8.2 Session focus and day-mode resolution

### Step A — pick focus / next action

Deterministic order over resolved `items` (never a single day boolean):

| Priority | Condition | Focus / next action |
|---:|---|---|
| 1 | Historical date (`date < today`) | No current recommendation. `coachingMode:'historical'`; only record/adherence/history presentation. |
| 2 | Explicit active session record exists and is `in_progress` (including a one-off active context) | Focus that session; `nextAction:'resume'`; other items remain visible, none marked done by this. |
| 3 | Unfinished carryover/unfinished programmed session (any active session, including crossing midnight) | Focus it (`nextAction:'resume'` or `'continue'`); original date identity preserved; today's remaining planned items still listed. |
| 4 | Remaining planned session(s) today (including moved-in/replacement or planned run after a completed strength session) | Focus earliest/only remaining planned item; `nextAction:'start'` or `'continue'`; if an earlier session completed today, acknowledge it separately. |
| 5 | No active/unfinished/planned work on a training day (all relevant items completed or no plan) | If any work completed: `nextAction:'review-completed'`, day all-complete; else rest/no-plan. |
| 6 | Planner/preview date (`date > today`) | `nextAction:'preview-only'`; schedule/resolved sessions only, no current readiness advice. |

A date is `allRelevantSessionsComplete` only when every relevant planned item
is done or skipped/moved-away and no active/unfinished/planned item remains.

### Step B — derive coaching mode / advice class

| Context | `coachingMode` | `adviceClass` | Progression policy |
|---|---|---|---|
| Historical date | `historical` | `historical` | n/a (no current advice; progression evaluated only at its own date if implemented) |
| In-progress session (active/carryover/one-off) | `in-progress` / `one-off` | `resume` (plus fatigue caution if constraints say so) | hold until session finishes; no auto-change |
| All relevant items done / completed work with nothing remaining | `done` | `completed` | normal for next session |
| Rest day (no planned items; includes moved-away + ordinary rest) | `rest` | `rest` (moved-away note if present) | normal |
| Skipped occurrence(s), no remaining plan | `rest` (skipped flag) | `rest` (skipped-not-missed copy) | unchanged |
| Programme context deload (planned flag/label/custom/applied) | `deload` | `keep-light` (even if readiness high) | `hold-planned-deload` / `hold-applied-deload` primary |
| Return adjustment/ease-back active (and no deload) | `ease-back` | `ease-back` | `hold-return` (or `ask-starting-load` for restart) |
| High fatigue/risk or high-confidence low readiness (independent/group-capped; no higher context above) | `recover` | `recover-optional` | `hold-recovery` |
| Baseline/load unknown, no higher context | `insufficient-evidence` | `baseline-building` | normal or `hold-missing-evidence` for progression |
| Normal training day | `train` | `follow-plan` | normal |
| Normal training day + high-confidence strong readiness | `train` | `follow-plan` (may note strong recovery; never mandatory push) | normal |

No rule produces push/high-intensity/PR copy for `done`, `rest`, `skipped`,
`deload`, `ease-back`, `recover`, `in-progress`, `one-off`, `historical`, or
baseline-building.

## 8.3 Required overlapping-condition resolutions

| # | Overlapping condition | Resolution |
|---:|---|---|
| 1 | **Completed morning run + active afternoon strength** | Items: completed run + `in_progress` strength. Focus = active strength (`resume`); day not done; acknowledge morning run; no duplicate recommendation to start. |
| 2 | **Completed strength session + planned evening run** | Items: completed strength + planned run. Focus = planned run (`continue`/`start`); strength completion acknowledged; day not done; no "session complete" copy that hides the run. |
| 3 | **Completed one-off alongside unfinished programmed session** | Both items retained. Unfinished programmed session stays `unfinished`/`planned` and is focus if no other active session; completed one-off is history only. An active unfinished one-off owns active focus when `activeStrengthSessionKey` is that one-off; programmed session is not marked done. One-off never changes programme progression. |
| 4 | **Multiple completed activities on one date** | All items completed; dedupe canonical identities (import+native same activity = one; distinct sessions = each). If no remaining planned/active work → `done`; if remaining → focus remaining planned/active. No double load/count. |
| 5 | **Active session crossing midnight** | Resolved as `carryover` item with original `originDateISO`/week/day identity; focus = resume/continue; not today's completed session; today's own planned items remain separately visible (blocked until carryover resolved/discarded as existing UX defines); no duplicate session created. |
| 6 | **Moved-away session and ordinary rest** | Both have no training item: `rest`; moved-away note identifies destination date/title; no training mission or advice. |
| 7 | **Skipped session and ordinary rest** | No training item: `rest` with `skipped` flag/copy "Skipped for this week — not a missed session"; no missed penalty/progression advance; weekly-review denominator excludes it; ordinary rest has no skip note. |
| 8 | **Moved-in session replacing a moved-away session** | Resolve all slots targeting date and source moved-away slots from item list, not weekday boolean. A moved-in session is a real planned/training item; day is not rest merely because the weekday's original slot moved away. Moved-away note only applies to the moved slot; stale stamps ignored. |
| 9 | **Deload + return adjustments + time adaptation** | All programme/session facts retained: deload applies its prescribed load/volume once; return adjustment does not double-reduce when deload already covers (existing return analysis); time adaptation trims only through its preview/apply and records adapted. `coachingMode:'deload'`; notes mention return/adapted context; progression policy priority: deload > return > adapted > recovery; no stacked automatic reductions. |
| 10 | **High fatigue during an active session** | Focus remains active (`resume`); fatigue caution is appended as advisory ("keep remaining sets comfortable; finish early if needed"); no automatic stop, cancel, shorten or reduce; safety/fatigue card remains; future progression hold may apply; session identity/completion untouched. |
| 11 | **Historical dates vs today's current recommendation** | `date < today` → `historical` resolution using activation/programme/phase effective at that date; no readiness/load/risk-based recommendation, projection, dismissal or "today" action. Future dates → `preview-only`; no current readiness advice. |
| 12 | **Programme rotation and week boundaries** | Resolve programme week from activation anchor/stamp (`programWeekStartISO`, weekStartedAt), not display `currentWeek`/calendar week rollover. Rotation computed per programme week; explicit stamped move/skip overrides rotation; stale-activation schedule entries ignored; week N rotation never leaks into N+1; calendar `weekStartDay` is presentation-only. |
| 13 | **Explicit user choices and existing overrides** | Resolution order: effective activation/programme for date → one-off/active explicit session → valid stamped schedule move/postpone/skip → week override blueprint (`dayBlueprintForWeek`) → rotation/flexible assignment → base template, plus deload/return/adaptation metadata. Persisted user choices are facts; coach advice never rewrites/moves/cancels them. |
| 14 | **Dismissal / display suppression (proposed policy)** | Applied in Layer 5 **after** the underlying recommendation/decision is computed. It only suppresses presentation of the daily coaching voice for its exact date/signature; it never changes recommendation calculation, progression policy, programme/schedule state, workout availability or stored data. Safety/fatigue warnings are not hidden. Not persisted in 4B. |

## 8.4 Signal-group cap (proposed 4D policy)

```
load group     = [acwrSpike, acwrElevated, deepFatigue, readiness load component]
                 -> one group vote, max watch/caution alone
readiness group= [lowReadiness, readinessDip, sustained sleep debt, HRV suppressed]
                 -> high only with high confidence + meaningful/sustained evidence or independent group
effort group   = [highRpeStreak] -> watch only; never progression hold
context        = deload / return / adaptation -> progression hold facts, not fatigue points
performance    = repeated misses/e1RM -> progression decision, not risk
data-quality   = baseline/stale/missing/conflict -> suppress interpretation; not "bad"
```

See [`06-evidence-ledger.md`](06-evidence-ledger.md) and
[`05-confirmed-defect-register.md`](05-confirmed-defect-register.md) D-06. This
is a **proposed product policy**, requiring owner approval in 4D; it is not
implemented in 4A/4B except where existing behaviour already aligns.

## 8.5 Precedence acceptance rules

1. `EffectiveDay` is a pure function of state/programme/date; it returns an
   ordered list of items, never a single weekday-derived boolean.
2. Multiple sessions on a date are each resolved; no surface silently drops a
   planned/active item because another was completed.
3. Only `EffectiveDay` determines session identity/title/kind/date; only
   `completion-policy` determines session completion; only
   `resolveProgramPhase` determines deload.
4. `DayDisposition` chooses focus/next action deterministically from items +
   constraints; same input → same output (golden fixtures).
5. No "push/high-intensity/PR" copy in prohibited modes.
6. Insufficient baseline always suppresses load-based conclusions regardless of
   RPE count.
7. Read-only evaluation never writes state/history/progression/schedule/
   prescriptions/preferences.
8. Dismissal is a Layer-5 presentation filter after computation (when later
   implemented); it cannot change the recommendation object or product state.
