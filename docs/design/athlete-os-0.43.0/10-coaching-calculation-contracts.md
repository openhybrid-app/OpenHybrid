# 10 — M5: Intelligent coaching and calculation contracts

*Status: proposed. Prototype evidence: `10-coaching-*`, `11-weekly-review-*`;
interactive routes `#/coaching`, `#/weekly-review`.*

## 1. Position

Coaching is a **transparent, evidence-informed, deterministic local
recommendation layer** over the canonical calculation owners. It works offline
with no account, wearable, nutrition log or AI service. Missing data lowers
confidence instead of producing misleading advice. Every recommendation
explains what, why, evidence, confidence, missing information and alternatives;
users can accept, adjust, dismiss and reverse where applicable. The system
never silently rewrites a programme, completed workout, prescribed load or
calorie target and makes no medical diagnosis.

An optional AI-assisted presentation layer may be evaluated later as a separate
decision; it is not a dependency of core coaching and would only rephrase an
already-computed recommendation with explicit consent.

## 2. Canonical inputs (reuse, never recompute)

| Input | Existing owner | Missing-data behaviour |
| --- | --- | --- |
| Planned/scheduled/actual day structure | `js/coaching/effective-day.js`, `js/schedule/week.js`, completion policy, one-off/session status | Days with unknown/unrated sessions flagged; never invent planned work |
| Strength history/records/progression | `js/activities/accounting.js`, `js/strength/e1rm.js`, `records.js`, `pr-index.js`, `js/workout/exercise-history.js`, `js/progression/*` | First-ever lift is baseline, insufficient evidence; no PR/fabrication |
| Volume/set accounting | `js/workout/volume-accounting.js`, `canonical-volume.js`, `canonical-set-view.js`, `js/analytics/volume-guide.js` | Structured/warmup handling preserved; unrated/invalid sets excluded explicitly |
| Programme prescription/targets | `js/prescription/*`, `js/set-plan/*`, `js/progression/evaluate.js` | Missing TM → needs-input, no 0 kg; no auto target writes |
| Running/endurance | `js/metrics/metrics-running.js`, `js/analytics/running-detail.js`, `endurance.js`, `best-efforts.js`, `js/state/run-sessions.js` | No distance/pace/effort from missing GPS; estimates labelled |
| Conditioning/F45/motorsport | canonical classification/activity accounting (`conditioning`, `motorised` categories) | Unknown duration/effort not zero; motorised separate from human load |
| Training load | `js/metrics/training-load.js`, `js/analytics/hybrid-balance.js`, recovery/readiness owners | Unrated sessions not counted as zero; low coverage lowers confidence |
| Recovery/readiness/sleep/HRV/RHR | `js/analytics/readiness.js`, `scoring/readiness-scoring.js`, `recovery-baseline.js`, `recovery-overview-model.js`, wellness/health sources | Stale/missing signals shown as missing; no fabricated readiness score; no punishment for no wearable |
| Bodyweight/composition | `js/metrics/bodyweight.js`, `measurements.js` | Observed weigh-ins/trend only; no tissue prediction |
| Nutrition (optional, M4) | New nutrition models: logged-day adherence, targets, weight trend, estimate coverage | Missing intake days excluded; coaching never requires nutrition |
| Profile/goals/schedule/equipment/constraints | existing profile/goals/equipment/schedule/experience owners | Missing goal/equipment produces honest alternative/no suggestion |
| Subjective fatigue/soreness | new optional check-in fields (additive, user-entered) or existing wellness check-in if present | Missing = missing, never assumed normal or bad |

All inputs are passed as a frozen snapshot/context; no model reads DOM/localStorage.
Recommendations include `inputFingerprint` (stable hash of rule id + cited
inputs/values/date) so dismissal applies to the same evidence, not future data.

## 3. Recommendation contract

Proposed pure model output (`js/coaching/model.js`):

```ts
export interface CoachingRecommendation {
  id: string;                    // deterministic stable key: `coach:<ruleId>:<scopeKey>:<fingerprint>`
  ruleId: string;                // e.g. 'strength.progression.ready'
  domain: 'strength'|'running'|'conditioning'|'hybrid'|'recovery'|'schedule'|'nutrition'|'body';
  scope: { date?: string; weekStart?: string; exerciseId?: string; sessionId?: string };
  priority: 1|2|3;               // one primary daily max; secondary below
  eyebrow: string;
  title: string;                 // short imperative/sentence-case
  summary: string;               // what is recommended (plain language)
  why: string;                   // why it is recommended (explanation)
  evidence: Array<{
    label: string; value: string; unit?: string; dateRange?: string;
    sourceOwner: string;           // canonical owner module/rule
  }>;
  confidence: 'high'|'medium'|'low'|'insufficient';
  confidenceReason: string;
  missingData: string[];         // explicit gaps, never hidden
  alternatives: Array<{ id: string; label: string; summary: string; tradeoff?: string }>;
  action: {
    kind: 'preview-session-target'|'preview-progression'|'preview-deload'|'open-diary'|
          'preview-schedule-change'|'open-recovery'|'none';
    label: string;               // e.g. 'Preview in session'
    requiresConfirmation: true;  // always true for any plan/target change
    reversible: boolean;
  };
  safety: { flags: string[]; medicalDisclaimer?: string };
  validity: { computedForDate: string; validUntil?: string };
  inputFingerprint: string;
  createdAt: string;             // derived clock injected (not wall clock in pure model)
}
```

**Invariants:**

- `evidence` entries reference recorded observations/ranges and canonical owner
  names; no invented values; estimates explicitly labelled `est.`.
- Missing required inputs → rule returns no recommendation or a
  `low/insufficient` recommendation explaining why (e.g. “Need one more
  comparable session”), never a fabricated score.
- `confidence` is qualitative and derived from rule-specific coverage
  requirements; documented per rule.
- `action` never mutates; it opens a preview/edit flow with the user's explicit
  confirmation through existing owners (e.g. session override/plan draft/calorie
  target editor).
- Primary daily recommendation: at most one primary; others secondary; dedupe by
  scope/rule; deterministic ordering by priority then domain order then id.
- Recommendation is derived on demand and cached by input revision; only user
  **decisions** are stored in `state.coaching.decisions` (keyed by `id`/rule +
  fingerprint): `{ state: 'accepted'|'dismissed'|'snoozed'|'adjusted', optionId,
  decidedAt, note?, reversibleUntil? }`. Decisions sync as entities; they do
  not store the recommendation text as truth.
- Dismiss snoozes the same evidence for 7 days (or until inputs change);
  “not relevant” reason optional; Undo/reverse restores undecided; accepted
  preview remains a preview until applied in the owning surface; no automatic
  target writes.

## 4. Rule catalogue v1 (thresholds proposed, calibrate with owner)

All numerical thresholds below are initial proposals for discussion, not
clinical or validated performance standards. Rules must cite exact values and
avoid false precision; they are deterministic and covered by unit tests.

| Rule ID | Domain | Trigger / guard | Output / action | Confidence & missing |
| --- | --- | --- | --- | --- |
| `strength.progression.ready` | strength | Last 2 comparable sessions for same exercise/setup completed all prescribed working reps at or below target RPE (if tracked), no override/miss; double-progression rule permits load/rep increase | Suggest next target (rep increment or load step per progression policy) via existing evaluator; action `preview-session-target`; alternatives hold/add rep | High if 2 clean sessions + effort; Medium if only 1 clean session or effort missing; Low if RPE missing and reps borderline; missing TM → no suggestion |
| `strength.progression.plateau` | strength | No improvement in comparable e1RM/top set or prescribed reps over e.g. 4–6 comparable exposures with adequate effort/volume, or repeated failed target | Suggest variation/volume/deload review, not “diagnosis”; action `preview-progression` | Medium/Low depending on session count/effort completeness; missing sessions noted |
| `strength.volume.maintenance` | strength | Weekly working sets per muscle/focus below/beyond user-confirmed guide range while recovery/load stable | Suggest review of volume guide; no automatic set insertion | Low/Medium; heuristic muscle credits caveat |
| `strength.deload.candidate` | recovery/strength | Evidence gate: multiple readiness/load/performance signals degraded over 2+ weeks (e.g. rated load spike + RPE rise + poor sleep/readiness, not single bad day); never from missing data | Suggest deload review or reduced week; action `preview-deload`; alternatives keep training/reduce volume | Requires sufficient coverage; low if wearables missing; never medical |
| `load.acute_change` | recovery/hybrid | Rated load/volume spike vs 4-week average beyond guard (e.g. >20–30%) with rated coverage adequate | Suggest keeping next session/easy day easy or review schedule | Missing/unrated sessions excluded → confidence reduced |
| `hybrid.interference.run_lower` | hybrid | Hard run (high RPE/long duration/known high intensity) in preceding 24h before planned lower-body strength (or vice versa) with recorded evidence | Suggest swap/easy/reorder via preview-schedule-change; alternatives keep plan | Medium if RPE/type recorded; Low if unrated; no hard physiological claims |
| `hybrid.spacing.conditioning` | hybrid | Two high-effort conditioning/strength days back-to-back with poor sleep/readiness trend or spike | Suggest spacing/keep one easy | Low/Medium |
| `running.easy_cap` | running | Planned/recorded easy runs show pace/HR drift/too-fast vs user threshold? Or weekly load spike/long run progression >~10% with context | Conversational/easy reminder or schedule review; avoid rigid rules if no evidence | Only when recorded HR/pace/RPE exists; otherwise generic evidence-free tips omitted |
| `conditioning.load_balance` | conditioning | Conditioning minutes/sRPE high vs strength/endurance with recovery signals | Suggest review of high-intensity density | Medium/Low |
| `schedule.missed_reschedule` | schedule | Missed planned session(s) within current week, no explicit skip/illness reason; athlete has schedule flexibility | Suggest move to available day or skip using existing schedule/adaptive owner; action `preview-schedule-change`; alternatives keep missed/delete | High for fact of miss; Medium for reschedule suitability; never auto-move |
| `recovery.readiness_low` | recovery | Readiness band low/limiting signal with sufficient inputs (not single stale/missing signal) | Suggest easier session/rest/review recovery; alternatives keep session | Requires enough signals; stale data → low/insufficient; never diagnose illness |
| `recovery.sleep_debt` | recovery | 2–3 nights below personal sleep baseline (if recorded) | Suggest recovery-focused adjustment / earlier wind-down; optional swap | Low/Medium; no wearable → omitted |
| `hybrid.balance_ratio` | hybrid | Strength-only or endurance-only imbalance over 28 days vs user goal/balance preference | Suggest optional balancing focus; no guilt/punishment | Low by default (preference-dependent) |
| `nutrient.protein_gap` | nutrition | Logged-day protein average below user target on adequate logged days; **day incomplete → no low-protein conclusion** | Suggest meal idea/review target; action open-diary | Low/Medium based on coverage; day incomplete is explicitly not low |
| `nutrition.weight_trend` | nutrition/body | Multi-week observed weight trend vs user rate goal with adequate logged days/weigh-ins | Suggest target review with estimated maintenance range + evidence; action opens target editor, never auto-applies | Medium if coverage sufficient; else no/insufficient |
| `nutrition.fibre_gap` | nutrition | Fibre logged-day average below target with adequate coverage | Optional gentle suggestion; alternatives no change | Low/Medium |
| `body.recomposition_context` | body | Weight stable while waist/measurements trend changes or vice versa | Observational summary, not physiological claim | Low; measurement coverage |
| `goals.progress_summary` | all | Periodic goal progress based on recorded evidence only | Weekly review context, no action needed | Coverage-based |
| `weekly.review` | all | Weekly summary (see §6) | Review with suggestions; not a rule that mutates | Coverage-based |

Rules not matched produce **no output**; empty state says “No suggestions right
now — your plan is unchanged. More consistent data improves confidence.”

## 5. Confidence, ordering and missing-data policy

- **Coverage-first:** each rule declares required inputs and minimum counts
  (e.g. 2 comparable sessions, 4 weekly sessions, 10 logged nutrition days,
  5 sleep nights). Missing required input → rule does not produce a
  recommendation (or a low-confidence “need data” state if the user explicitly
  asks “why no suggestion?”).
- **Qualitative levels:** `high` = complete recent direct evidence for rule,
  consistent across required inputs; `medium` = sufficient but some gaps or
  moderate variability; `low` = partial evidence; `insufficient` = cannot
  recommend. Never percentage precision on subjective judgments.
- **Missing data always listed** under `missingData` and shown in UI; it is not
  silently filled from defaults. No punishment/red warning for not connecting a
  wearable/tracking nutrition; absent data simply lowers scope.
- **Priority** per day: safety/recovery → planned-session progression/load →
  schedule/missed → hybrid/running/conditioning → nutrition/body. One primary
  shown; others available below/disclosure. Weekly review shows all accepted
  thresholds with confidence; no duplicate overlapping rules (e.g. deload +
  acute spike merge/choose dominant with cross-reference).
- **Staleness:** data older than configured window is missing, not zero;
  recommendations carry date/validity; external input updates recompute and
  change fingerprint so prior dismissal does not hide new evidence.

## 6. Weekly review contract

Pure `buildWeeklyReview(state, weekStartISO, options)` composes: planned vs
completed sessions (existing completion/effective-day owners), missed/skipped
with reasons if recorded, modality split/rated load vs 4-week average with
unrated caveat, strength progression/records, running/conditioning summary,
recovery/sleep coverage, optional nutrition adherence/weight trend with logged
day count, data coverage and missing inputs, suggestion list with evidence/
confidence/alternatives/actions. No fabricated stats, no “you should have”
shaming; wording neutral (“4 of 5 planned sessions recorded”; “Sunday easy run
had no recorded reason”). Deterministic for given state/week/tz; output has
`inputFingerprint` and can be exported locally for sharing (existing share
privacy pattern; never auto-upload).

Prototype weekly review demonstrates: 4/5 sessions, 1,727 sRPE +7% vs 4-week
average 1,617, sleep 7h28m on 5/7 nights, 24/30 nutrition days, suggestions
with accepted preview-only + Undo, Next week glance.

## 7. Interaction flows and reversibility

- **Daily coach:** primary card with eyebrow/confidence, title, why, evidence
  bullets, confidence + missing boxes, alternatives radio-like options,
  primary action label (e.g. “Preview in session”), Dismiss, Undo after either;
  secondary notes collapsed below. Prototype implements select alternative →
  accept/dismiss → Undo with preview-only messaging.
- **Weekly review:** each suggestion has why/evidence/confidence/missing/
  alternatives/action + Dismiss; accepted state says preview only + Undo.
  “Open diary” action navigates to diary; no auto change.
- **Applying an accepted suggestion:** opens the owning existing flow (session
  target preview / programme draft / schedule move / target editor) prefilled
  where appropriate; user confirms there; if applied to programme/plan, normal
  Undo/revision rules apply; decision record notes acceptance, not mutation.
- **Dismiss/reverse:** dismissal hides same fingerprint for 7 days; “reset
  dismissed coaching” in settings clears dismissals; no hidden punishment.
- **No silent mutations:** tests assert that computing, accepting, dismissing,
  snoozing or undoing recommendations never changes programme, session
  snapshots, completed workouts, nutrition targets, or scheduled dates without
  an explicit owning action.

## 8. Worked examples (deterministic)

**Example A — Bench progression (prototype):**
Evidence: last two Upper A sessions 4×5 @ 82.5 kg RPE 7.5 and 8, all reps
completed, no override; missing HRV today. Rule `strength.progression.ready`
→ confidence **Medium** (two sessions clean but HRV missing is not required;
confidence label reflects available evidence/coverage), suggestion “Add one rep
on the final Bench Press set”; why cites double progression; alternatives “Keep
82.5 kg for all four sets” / “Increase to 85 kg only if warm-up feels fast”;
action preview; plan unchanged until accepted in session preview.

**Example B — Deload evidence guard:** one poor night/sleep and one high-RPE
session are **not** enough for `strength.deload.candidate`; rule requires
multi-signal trend and sufficient coverage, so no deload recommendation appears;
instead readiness may show limited signal and `recovery.sleep_debt` might be
low-confidence if 2–3 nights recorded. Missing wearable → no sleep rule; app
does not recommend a deload from absent data.

**Example C — Nutrition incomplete day:** Protein 88 g of 180 g with dinner
unlogged; `nutrient.protein_gap` does **not** fire because day is incomplete;
secondary note says dinner unlogged and confidence “Low — day incomplete”.
Weekly review can reference logged-day average (166 g over 24 days) with
coverage caveat and no automatic target increase.

**Example D — Active workout protection:** Desktop edits Tuesday squat target
while phone is mid-session; coaching/plan recommendation remains preview; sync
protects active occurrence (`2027-01-04:mon` etc); no recommendation finishes,
pauses or rewrites live sets.

## 9. Optional AI-assisted presentation (later, separate decision)

If approved later, an AI layer may only rewrite already-computed deterministic
recommendation text for readability/personal tone, using no calculation or
write authority, explicit opt-in, transparent “AI wording” label, local/no
external default, never required for core coaching. No cloud AI dependency in
0.43.0 core. Model prompts/evals/privacy would need separate design and owner
approval.

## 10. Acceptance criteria

- **AC-M5-1:** Recommendation contract implemented as pure models; every output
  satisfies schema (what/why/evidence dates+units+owner/confidence/missing/
  alternatives/action/reversible); no recommendation without evidence or with
  fabricated values; deterministic given state/date/tz.
- **AC-M5-2:** Rule tests cover each rule's trigger, non-trigger, missing-data,
  stale-data, unrated coverage, first-ever lift, partial day, motorised
  separation and hybrid cases; insufficient data yields no misleading advice.
- **AC-M5-3:** Accepting/previewing opens existing owning flows; computing/
  accepting/dismissing/undoing never writes programme, completed workouts,
  prescribed loads or calorie targets without explicit confirmation in the
  owning surface; decisions stored/reversible/synced as entities.
- **AC-M5-4:** Daily coaching and weekly review visual/accessibility/200% text
  verified at 320–1440, Light/Dark/AMOLED, keyboard/screen-reader labels,
  44 px targets; no interference with active workout/rest/receipt; existing
  Today/brief/progression/readiness tests green.
- **AC-M5-5:** No wearable or nutrition tracking required; absent data lowers
  confidence/shows missing, never blocks training or triggers shaming; no
  medical diagnoses/claims; estimates/labels honest.
- **AC-M5-6:** Weekly review numbers reconcile with canonical owners (no
  discrepancy with Analytics/History/load coverage); export/share stays local
  and privacy-filtered.
