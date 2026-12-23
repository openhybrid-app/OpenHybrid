# 09 — Athlete scenario matrix

**Evidence status: these 34 scenarios are deterministic synthetic design
specifications and proposed regression fixtures. They were NOT all executed in
Phase 4A.** Only the behaviours cross-referenced to executable repro IDs
(`A1`, `B1`, `B2`, `C1`, `D1`, `D2`, `D3`, `E1`–`E7`) in
[`05-confirmed-defect-register.md`](05-confirmed-defect-register.md) were
executed in 4A. "Current" for other scenarios is a static source-code reading
labelled accordingly; it must become an executable regression test during the
relevant implementation milestone before being claimed as verified.

"Expected" is the target behaviour for Phase 4B–4F. "Regression" names the
proposed test file(s) under `tests/` to add in the relevant implementation
milestone.

## S01 — Beginner with no history

- **Inputs:** new onboarding profile, no weeks, no health data, programme
  assigned, current week 1, Monday session planned.
- **Current:** baseline `no-history`; readiness baseline-building; load excluded;
  recommendation returns "Building your baseline" only when `recentRpes < 2`;
  with two logged RPEs in week 1 it returns "Load is low — ramp it up" /
  Detraining (A1, D-01; **executed reproduction**).
- **Expected:** "Building your baseline — train as planned and keep logging";
  no ACWR/detraining language until 28 observed days and 8 loaded days; no
  readiness score shown; first-session copy explains baseline.
- **Recommended action:** 4B fix D-01 and route through `DayDisposition`; keep
  baseline-build mode.
- **Must remain unchanged:** no load interpretation, no fabricated score, no
  mandatory wellness check-in, first-session onboarding.
- **Confidence:** high.
- **Regression:** `tests/coaching_disposition.test.js`: no-load baseline cases
  with 0, 1, 2, 5 RPE entries; assert no `Detraining`/`ramp` copy.

## S02 — Experienced strength athlete

- **Inputs:** 12 weeks of 4-day barbell programme, established baseline, 4 sets
  × 5–8 Bench Press, hit 8 reps at 100 kg all sets with RIR 2 last session,
  healthy sleep/HRV, no risk signals.
- **Current:** recommendation "On track — stick to the plan"; TI1 suggests
  102.5 kg; Hybrid Score high; no contradiction found in this path.
- **Expected:** same plan confirmation; exercise target shows 102.5 kg with one
  clear reason/source ("You reached 8 reps on all 4 sets at 100 kg on 14 Dec");
  no extra cards/gauges.
- **Recommended action:** 4C keep progression logic; surface reason via
  EvidenceEnvelope; no change to core.
- **Must remain unchanged:** TI1 strict prescription matching, double
  progression, no automatic load transfer outside comparable history.
- **Confidence:** high.
- **Regression:** existing `progression_consistency` + new disposition golden
  fixture for normal productive day.

## S03 — Hybrid athlete training four days per week

- **Inputs:** 4 lifting days + 2 runs, established baseline, balanced load,
  current week in build phase, normal recovery, one fixed Saturday long run.
- **Current:** Home Hybrid balance shows split; Hybrid Score includes strength,
  endurance, load pillars; recommendation describes today's plan; no
  interference/schedule advice beyond fixed anchor.
- **Expected:** one daily recommendation; planned workout shows both modalities;
  fixed long run visible and protected; balance is descriptive (not a universal
  50/50 prescription if goal is strength/endurance).
- **Recommended action:** 4B effective-day + 4E optional conflict preview; keep
  descriptive balance.
- **Must remain unchanged:** four destinations, one primary action, fixed runs
  remain anchors, no automatic reschedule.
- **Confidence:** high.
- **Regression:** `tests/effective_day.test.js` hybrid day, fixed run; existing
  `hybrid_balance`/`hybrid_load`.

## S04 — Athlete without a wearable

- **Inputs:** no Garmin/Health Connect, no wellness log, three weeks of app
  logged lifting/running, baseline insufficient until 28 days.
- **Current:** readiness `hasData=false`/baseline-building when no signals;
  load excluded until baseline; Home quiet; risk only highRpe/scoreSlide (load
  gated). Later, with established load and no readiness signals, readiness may
  use load only (1 signal → low confidence) or no score.
- **Expected:** recovery stays unknown unless wellness check-in; load-based
  readiness remains contextual/low confidence; never fabricate sleep/HRV.
- **Recommended action:** 4B/4D keep unknown explicit; surface optional
  wellness check-in without mandating.
- **Must remain unchanged:** no permission requirement, no connectivity nag,
  "One signal is not enough to push/back off".
- **Confidence:** high.
- **Regression:** `tests/coaching_disposition.test.js` no-wearable fixture;
  readiness snapshot tests.

## S05 — Garmin-connected athlete

- **Inputs:** Garmin daily sleep 5.0/5.1/5.2 h for last 3 nights, HRV baseline,
  RHR normal, no Health Connect sleep array, established load baseline.
- **Current:** readiness sees Garmin sleep (sleep component 30); risk returns no
  `sleepDebt`; coach evidence says no completeness limitation because it reads
  HC only (D-05/D2).
- **Expected:** one merged health source; `sleepDebt` watch/high per policy;
  evidence names Garmin Connect and date; readiness/risk/evidence agree.
- **Recommended action:** 4D consolidate readers; 4B disposition may show
  "three short nights — keep today at plan / consider easing".
- **Must remain unchanged:** provider priority, no averaging, no fabricated
  values, offline.
- **Confidence:** high (defect reproduced).
- **Regression:** `tests/health_source_consistency.test.js`: Garmin-only sleep
  drives readiness + risk + evidence; conflict priority cases.

## S06 — Incomplete recovery data

- **Inputs:** sleep logged, no HRV/RHR, no wellness; established load.
- **Current:** readiness uses sleep + load (2 inputs → moderate); recommendation
  still uses load/ACWR only; morning briefing can show readiness line with
  moderate confidence; source disclosures available.
- **Expected:** "Developing read" language; no strong push/recover conclusion;
  unknown signals remain unknown; recommendation says follow plan.
- **Recommended action:** 4B route readiness context into disposition with
  confidence limit; 4D no change to weights.
- **Must remain unchanged:** weights redistribution for missing signals; no
  "high confidence" from 2 signals.
- **Confidence:** high.
- **Regression:** readiness tests + disposition confidence assertions.

## S07 — Stale wearable data

- **Inputs:** last sleep/HRV/RHR reading 5 days ago; current day app history
  logged; established baseline.
- **Current:** readiness excludes readings older than 2 days (listed in
  `excluded`), reduces available signals; `risk.recentSleepAvg` excludes sleep
  older than 2 days too (its own path). Recovery baseline marks stale. Good.
- **Expected:** stale not treated as current and not as poor; "no recent
  readings / limited" copy; no push/back-off from stale data.
- **Recommended action:** 4D ensure all readers share staleness; expose date
  in evidence.
- **Must remain unchanged:** age gates and excluded list.
- **Confidence:** high.
- **Regression:** existing stale tests + new Garmin stale case.

## S08 — Poor sleep with otherwise normal performance

- **Inputs:** one 5 h night, HRV baseline, RHR normal, normal load, yesterday
  solid session at target.
- **Current:** readiness sleep component low; risk does **not** flag
  `sleepDebt` (requires 3 nights); recommendation unchanged (load-based);
  briefing mission only mentions push if readiness high; may say normal.
- **Expected:** one poor night is context, not a programme rewrite; brief
  mention in evidence; keep plan; optional "reassess warm-up"; no `recover`
  unless additional signals over days.
- **Recommended action:** 4D preserve 3-night debt threshold; 4B disposition
  copy should be allowed to mention sleep context without changing mode.
- **Must remain unchanged:** one night alone does not trigger deload/risk high;
  no mandatory check-in.
- **Confidence:** high.
- **Regression:** `risk.test.js` one-night test preserved; disposition test
  asserts mode `train` and no deload.

## S09 — Excellent readiness during a deload

- **Inputs:** week 4 planned deload, readiness 92 high confidence, gym day
  planned, no other risk.
- **Current:** recommendation says Deload/keep light; **briefing mission says
  "you're primed, a good day to push"** (B1); coach-qa says push (B2);
  `dayVerdict` mode deload but unused; progression may still project next slot
  and prescribe an actual load increase if deloadApplied/flag (E5/E5b;
  **executed reproductions**).
- **Expected:** deload mode wins over readiness; no push copy in any surface;
  progression hold; friendly explanation that strong recovery supports the
  deload.
- **Recommended action:** 4B wire verdict + remove push from mission/QA; 4C
  deload truth in progression.
- **Must remain unchanged:** deload note, lighter prescription, no silent
  rewrite; athlete may explicitly choose to skip/override.
- **Confidence:** high (reproduced B1/B2/E5/E5b).
- **Regression:** `tests/deload_consistency.test.js`: briefing mission,
  coach-qa, card, recommendation, progression next slot all deload-aware.

## S10 — High fatigue with strong recent progression

- **Inputs:** established baseline, ACWR 1.25, TSB −20, 3 nights ~5.5 h, high
  confidence readiness 48, recent PR in Bench Press, no high RPE streak.
- **Current:** risk may be watch/high depending signals; recommendation may
  say "on track"/"moderate"; progression adaptive/TI1 receives
  `recoverySignal` watch/high and holds load; `product` can still show
  progression receipt from strong recent history; risk copy says back off.
- **Expected:** one coherent message: "You've progressed well, but recovery
  signals are stacking — hold today's load and keep volume at plan; review
  after sleep improves." No automatic progression increase; no programme
  rewrite; no double penalty.
- **Recommended action:** 4B/4D unify signal wording; 4C ensure hold reason
  names recovery rather than "uncomparable".
- **Must remain unchanged:** progression never auto-reduces from a single load
  signal; `highRpeStreak` ignored by progression; athlete can override.
- **Confidence:** moderate-high.
- **Regression:** disposition fixture high fatigue + progression fixture
  returning `hold-recovery` and no load-up.

## S11 — Planned rest day

- **Inputs:** Sunday rest day in programme, established history, wellness not
  checked in, readiness high.
- **Current:** recommendation rest day; briefing mission asks for wellness
  check-in until done, then recovery; card rest; `projectScore` refuses gain on
  rest; Hybrid Score rest still counts? (consistency handles planned rest).
- **Expected:** same; no push/projection; rest action is check-in or easy walk;
  no new dashboard.
- **Recommended action:** 4B keep; ensure any readiness context does not turn
  rest into training.
- **Must remain unchanged:** rest day behavior, streak neutral rest, no
  projection gain.
- **Confidence:** high.
- **Regression:** `day_verdict.test.js` existing rest tests + briefing tests.

## S12 — Completed workout

- **Inputs:** today's planned gym day finished (all planned sets + explicit
  Finish), enough recovery data.
- **Current:** recommendation acknowledges session done, suppresses push;
  briefing mission done; card completed; projectScore canProject false;
  `dayVerdict` done but unused.
- **Expected:** same; Finish feedback shows meaningful performance changes
  (up/hold/why) and recovery note; no extra mandatory step.
- **Recommended action:** 4B wire done disposition; 4G finish UX from mockup.
- **Must remain unchanged:** completion lifecycle, no history rewrite, local
  save, explicit finish.
- **Confidence:** high.
- **Regression:** existing completion/finish tests + disposition done fixture.

## S13 — Missed workout

- **Inputs:** Wednesday session not logged; today Thursday (another planned
  session or rest depending fixture); fixed Saturday run.
- **Current:** schedule missed options preview (complete today, move, shift,
  skip); coaching `strength-insight` has its own missed scan and can say "Start
  with your next planned workout"; daily recommendation doesn't mention missed
  directly; missed session doesn't advance progression. Weekly review
  adherence drops.
- **Expected:** one calm missed-session card/option in Train/Home, not a
  punitive daily verdict; no progression advance; skipped option not treated as
  missed; schedule preview stays preview-only.
- **Recommended action:** 4B effective-day knows skipped/unfinished; 4C no
  changes to progression; 4E optional interference only.
- **Must remain unchanged:** no auto reschedule, missed session never advances
  progression, fixed run not moved, history untouched.
- **Confidence:** high.
- **Regression:** `adaptive_schedule` existing + disposition test that missed
  does not create training mission on wrong day or rewrite.

## S14 — Shortened workout (time-adapted)

- **Inputs:** 45-min Upper Strength adapted to 20 min via Fit to time;
  prescribed sets reduced 4→2 on Bench Press; athlete completes 2 sets and
  finishes; correct session metadata.
- **Current:** completion records adapted, sets complete; progression treats
  set count mismatch as `insufficient-evidence` hold (E3 preserved); adherence
  expected sets uses adapted count; completion modified flag true.
- **Expected:** same progression hold but with explicit "Adapted session —
  progression held by design" copy; no "failed target"/"missed" language; next
  normal session progresses from last comparable full session.
- **Recommended action:** 4C pass adapted flag in ProgressionContext and
  rationale; 4B effective-day marks adapted.
- **Must remain unchanged:** completed sets immutable, adaptation metadata,
  restore behavior, no fake load-up.
- **Confidence:** high (preserved behaviour reproduced E3).
- **Regression:** `time_adaptation` existing + new adapted progression
  rationale/disposition test.

## S15 — Exercise substitution

- **Inputs:** programme Bench Press 4×5–8; athlete swaps to Dumbbell Bench
  Press for one session; completes sets; `liftMeta.origin` set; own DB history
  may exist.
- **Current:** substitution engine ranks with honest differences; logger uses own
  DB history or asks starting weight; progression rejects origin substitution
  (uncomparable) so no auto change for Bench Press or DB against program;
  session counts planned via linked substitution.
- **Expected:** same; daily/finish copy names substitution and own-history
  basis; no source load transfer; programme continues from original lift's
  last comparable session.
- **Recommended action:** 4C include substitution reason; 4B effective-day
  shows performed identity.
- **Must remain unchanged:** no weight transfer, completed set identity,
  preference scoping (this session vs future).
- **Confidence:** high.
- **Regression:** `substitution_engine` existing + progression origin test;
  effective-day/recap fixture.

## S16 — Temporary gym switch

- **Inputs:** active Gym A; switches temporarily to Gym B mid-session; logs
  Bench Press sets stamped `equipmentProfileId: gym_b`; gym ends and profile
  restores to A; next week back at A.
- **Current:** logger previous values filtered by active profile; **progression
  ignores stamp, so next A session suggests load from B performance** (E4
  reproduced with Gym B 100 kg → 102.5 kg in A); recap receipt also ignores
  stamp; mixed-profile-set session not detected in progression.
- **Expected:** progression/history/receipt treat Gym B session as different
  environment: at A show "No comparable Gym A history" / own legacy history or
  ask starting load; never carry B load to A; if mixed stamps within one
  session, mark uncomparable.
- **Recommended action:** 4C shared comparability context; filter all readers
  by session/active equipment profile, keep legacy unstamped rows compatible.
- **Must remain unchanged:** completed set stamps immutable, temporary switch
  restore behavior, no cross-gym assumption.
- **Confidence:** high (reproduced E4).
- **Regression:** `tests/environment_comparability.test.js`: logger,
  progression TI1/adaptive, recap, insight all respect profile; legacy rows.

## S17 — Two weeks away

- **Inputs:** last app session 16 days ago, consistent prior training, healthy
  baseline, current week not deload, no health data.
- **Current:** return analysis stage ease-back (>=15 days), suggests ~5% weight
  reduction (1 set if restart? per rules: short break consistent = 5% / 0
  sets); return sheet optional; progression returnStage ease-back holds load
  with lower rep target; daily briefing/coach-qa unaware return plan active.
- **Expected:** ease-back mode in daily disposition; suggestion consistent
  across return sheet, logger and progression; no illness inference; no push
  from high readiness; optional choice + Undo.
- **Recommended action:** 4B effective-day includes return flags; 4C align
  15/41 thresholds across insight/progression; 4D no medical language.
- **Must remain unchanged:** app-origin vs imported distinction, no template
  rewrite, choice always available.
- **Confidence:** high.
- **Regression:** `return_to_training` existing + disposition ease-back and
  no-push tests; threshold boundary tests 14/15/16.

## S18 — Six weeks away

- **Inputs:** last app session 45 days ago, sparse prior history, restored
  backup, current week perhaps deload.
- **Current:** return stage restart (>41 days); recommends choose starting
  load; if current week deload, no double reduction (weightPct 0 / sets min 1);
  progression returns `returning` no estimate; strength-insight return action
  (docstring says >21 days but code uses progressionReturnStage).
- **Expected:** restart/choose starting load; if deload, deload covers week;
  explicit no PR/no progression; brief honest note about restored dates.
- **Recommended action:** 4B/4C unify thresholds; ensure effective-day
  precedence deload > return > normal.
- **Must remain unchanged:** never auto-resume old loads, backup honesty, no
  illness inference.
- **Confidence:** high.
- **Regression:** return tests at 41/42 days; deload+return combined fixture.

## S19 — Genuine strength plateau

- **Inputs:** Bench Press 100 kg × 5 missed for 3 comparable sessions over 30
  days, same load/basis/convention, completed working sets at ceiling, no
  adaptation/substitution, moderate effort.
- **Current:** TI1 repeated miss → hold/`REPEATED_MISS` isStalled; adaptive
  repeated stall similar; Progress stall list shows lift; Home insight may
  offer "Start with next planned workout"/review. No automatic deload from stall
  unless user.
- **Expected:** one clear plateau explanation citing comparable sessions and
  target; suggestion to hold and review (or consider one step back with
  preview); never an automatic deload or medical claim.
- **Recommended action:** 4C keep evaluator; standardize rationale across TI1/
  adaptive; 4D optional deload preview.
- **Must remain unchanged:** 3 comparable sessions requirement, 14–56 day span,
  no single-failure trigger, no silent change.
- **Confidence:** high.
- **Regression:** `progression_repeated_miss` fixtures both evaluators; stall
  list owner consistency.

## S20 — Single failed lift

- **Inputs:** one Bench Press session where last set missed target (or hard
  effort RIR 0), previous sessions normal.
- **Current:** progression holds (hard effort) or misses once; no repeated miss
  yet; stall list shows no stall; recommendation normal for day; risk
  highRpeStreak requires 3 of last 6.
- **Expected:** "One off day — keep the load and repeat the target"; never label
  plateau, never reduce programme automatically, no detraining copy.
- **Recommended action:** 4C copy/rationale; 4B no risk escalation.
- **Must remain unchanged:** single miss is not plateau; RIR missing not
  failure.
- **Confidence:** high.
- **Regression:** adaptive/TI1 single miss returns hold/rep-up, `isStalled`
  false; disposition normal train.

## S21 — Repeated failed targets

- **Inputs:** same lift misses target in 3 comparable sessions at same load with
  hard effort and recoverySignal watch (e.g., poor sleep).
- **Current:** adaptive `repeatedStall` + hardEffort/recoveryWatch → reduce load
  one equipment step or review volume; TI1 repeated miss → hold with
  `REPEATED_MISS` (TI1 seems to only hold, no reduce? verify implementation);
  risk watch may produce recoverySignal watch; progression holds.
- **Expected:** one clear explanation ("Missed 3 comparable sessions at 80 kg;
  recovery signs are elevated — consider one step back to 77.5 kg or review
  volume") with explicit preview if action applied; no compounding second
  reduction (deload + return).
- **Recommended action:** 4C standardize repeated-miss/recovery rationale;
  4D ensure recovery-related hold not double counted.
- **Must remain unchanged:** three comparable sessions, same load/basis,
  equipment step feasibility; no automatic change.
- **Confidence:** high (existing adaptive tests) / medium for TI1 cross-path
  parity.
- **Regression:** both evaluators 3-miss × {hard effort, recovery watch,
  normal}; assert one decision, no double reduction.

## S22 — Improving reps at the same weight

- **Inputs:** Bench Press prescribed 4×5–8; athlete logs 4 sets at 75 kg:
  6,6,6,6 then next session 7,7,7,7; no load increase yet (double progression).
- **Current:** adaptive/TI1 rep-up path raises target reps, no load-up until
  top target; `progressed` guard means rising reps inside range never stall;
  stall list no stall; session recap shows next target reps.
- **Expected:** "Aim for 8 reps at 75 kg next time" (rep-up); no load increase
  yet; considered progress, not plateau.
- **Recommended action:** 4C keep; ensure evidence wording names rep progress;
  4G finish shows rep outcome.
- **Must remain unchanged:** double progression semantics, no load jump before
  top of range, range boundary not chased with extra reps above high.
- **Confidence:** high.
- **Regression:** existing progression tests + scenario fixture rep-up and
  rising-reps plateau guard.

## S23 — Heavy squats before a long run

- **Inputs:** planned Friday Back Squat 4×5 heavy @RPE 8, Saturday fixed long
  run 90 min easy; no race; current week build; no fatigue flags; athlete logs
  both.
- **Current:** scheduler protects fixed long run from moves; no coaching warning
  or suggestion about Friday lower-body load vs Saturday long run; hybrid
  balance only descriptive; load timeline adds both sRPE.
- **Expected:** **optional** low-confidence note/preview in 4E: "Long run is
  tomorrow and today's squats are a heavy lower-body session — you can keep
  both, or shorten/move today's session" with existing Fit/Move preview; must
  not block, auto-change or treat as injury risk; if programme intentionally
  has this pattern, respect it.
- **Recommended action:** 4E event/schedule conflict model using session
  modality, relative intensity (RPE/rep target), timing, fixed anchor, and
  user preference; reuse Phase 3 move/shorten preview.
- **Must remain unchanged:** fixed run anchor, no automatic reschedule,
  history/progression unchanged unless athlete applies an adjustment.
- **Confidence:** moderate (evidence plausible; product heuristic low certainty).
- **Regression:** `tests/hybrid_interference.test.js` fixed-run conflict
  fixture; no recommendation when fixed anchor/programme intentionally placed
  or user disables; preview only.

## S24 — Intervals after demanding lower-body training

- **Inputs:** heavy lower-body session yesterday evening, planned tempo/interval
  run today, no sleep/HRV data, established load baseline; athlete marks
  "legs sore" in wellness (or not).
- **Current:** recommendation uses ACWR (not single-session proximity); doesn't
  know intervals vs easy run beyond label "Run Day"; wellness soreness feeds
  readiness; no scheduling suggestion; no modality interference.
- **Expected:** optional gentle note: "Yesterday's lower-body session was
  demanding; if today's intervals feel flat, keep them easy or use Fit to time"
  — only if data supports (session intensity/volume + short gap), low
  confidence; never automatically swap/remove; if no wellness data, still
  unknown not fabricated.
- **Recommended action:** 4E use recorded session RPE/rep targets/muscle
  exposure + gap hours/days; prefer low-confidence optional suggestion; 4B
  disposition stays `train` unless recovery signals stack.
- **Must remain unchanged:** no automatic programme change, no mandatory
  check-in, no medical/injury claim.
- **Confidence:** emerging/low-moderate.
- **Regression:** hybrid interference fixture heavy-lower + intervals; no
  suggestion with opposite order/easy run; optional preview/undo.

## S25 — Upcoming endurance event

- **Inputs:** user-entered event date 3 days away (5K or half marathon),
  programme currently week 8 build without taper, today planned lower-body
  strength, baseline normal, no fatigue flags.
- **Current:** no event-date field exists; programme-phase labels may say
  "Race week" if authored programme; training status/taper only via programme
  labels or manual lighter week; predictions show 5k projections separately.
- **Expected (4F/4E):** optional event date in goals/profile; daily coaching can
  note "Event in 3 days — keep this session light / protect legs" as optional
  preview; no automatic taper rewrite; if programme already tapers, no duplicate
  adjustment; predictions/goal progress show event target without false ETA.
- **Recommended action:** build additive local `events`/goals model in 4F and
  read it in 4E conflict rules; require validation/import/export tests.
- **Must remain unchanged:** no cloud/account; programme edits remain previewed;
  no medical/injury predictions; existing taper labels honored.
- **Confidence:** high for gap; moderate for suggested behavior.
- **Regression:** event-aware disposition/conflict tests; import/export round
  trip; no event data → no change.

## S26 — High-volume endurance week

- **Inputs:** athlete adds two long runs/cycling activities manually + interval
  run, weekly endurance load far above usual, strength sessions continuing,
  established baseline; ACWR elevated, TSB negative, sleep normal, no
  wellness issues.
- **Current:** load timeline counts endurance sRPE (rated) or minutes fallback;
  risk may show acwrElevated/deepFatigue → high if TSB <= -25 alone (D-06);
  recommendation sees ACWR high → "Reduce load today"/trim gym volume; hybrid
  balance says endurance-heavy; no specific interference advice.
- **Expected:** descriptive load warning "Recent endurance load is well above
  your usual range — hold strength volume today; keep easy work easy"; avoid
  high "Overtraining risk" from load-only; optional reduce/shorten preview;
  preserve planned key session if athlete chooses.
- **Recommended action:** 4D require non-load corroboration for high; 4B
  disposition watch/recover based on evidence; 4E high-volume interference
  note; 4C no progression increase while recovery capped.
- **Must remain unchanged:** baseline gate, no fabricated RPE for unrated
  sessions, fixed anchors, optional changes.
- **Confidence:** high (load behavior) / moderate (advice).
- **Regression:** risk cap tests; disposition high-load-only yields caution not
  high; manual cycling fixture.

## S27 — Imported duplicate activity

- **Inputs:** same 10 km run imported from Garmin FIT and Strava/GPX on same
  date/time, plus native run log; slot index dedup rules.
- **Current:** activity model dedups same-date/activity identity; canonical slot
  index has duplicate handling; `training-load` timeline sums slots on date
  from canonical index; if duplicate remains due differing identity, load could
  double? Existing tests cover FIT identity/activity dedup.
- **Expected:** counted once; if two distinct activities genuinely occurred
  same day, both count; UI shows import source and no false duplicate load;
  coaching knows one run.
- **Recommended action:** 4B/4D test canonical dedup across load and hybrid
  balance; document identity; no behavior change unless defect found.
- **Must remain unchanged:** import source provenance, no silent deletion of
  real activity; dedup rules.
- **Confidence:** high (existing dedup tests) to verify in 4G regression with
  load effect.
- **Regression:** `tests/import_load_dedup.test.js` (FIT+GPX+manual) assert
  load timeline/balance/risk same as single activity.

## S28 — Garmin strength activity paired with native logging

- **Inputs:** athlete logs native strength session on day, Garmin watch also
  records strength activity for same time; imported Garmin FIT strength has
  duration/HR but no exercise names/sets.
- **Current:** imported activity lives alongside native week; `training-load`
  uses native week's `gymStats.time` and lifts for that day; imported activity
  in activities model may appear as separate activity row; `hybrid-load`
  activity history counts external activity + slot? Potential double-count in
  hybrid-load sessions/conditioning? Needs fixture. Native session completion
  ignores imported activity unless planned run/activity link.
- **Expected:** no double-counting of the same session in load/balance/streak;
  Garmin strength shown as source context for the native session (duration/HR)
  not a second workout requiring another session; keep native sets authoritative.
- **Recommended action:** 4B/4D verify pairing via activity identity/time or
  user link; count load once from native slot; if no native sets, imported
  strength is a real activity for history but not programme completion.
- **Must remain unchanged:** imported provenance, native sets authoritative,
  no fabricated exercises.
- **Confidence:** moderate (needs fixture; existing model has dedup helpers).
- **Regression:** `tests/import_load_dedup.test.js` Garmin strength + native
  slot; load timeline/balance/day completion/streak assertions.

## S29 — User-disabled recovery-aware progression

- **Inputs:** `settings.recoveryAwareProgression=false`; high risk watch/high
  from real signals; progression target met; otherwise normal.
- **Current:** `recoverySignalForState` returns null immediately; progression
  can load-up; Home readiness/risk warnings still appear; setting footer says
  this. Existing tests cover `optedOut`.
- **Expected:** same; no recovery hold on progression; warnings still visible
  on Home/risk; explain in settings/evidence. Risk high copy still suggests
  recovery but does not alter progression automatically.
- **Recommended action:** 4C/4D keep contract; ensure new unified disposition
  does not accidentally override user preference; maybe still show note.
- **Must remain unchanged:** toggle semantics and readiness/risk visibility.
- **Confidence:** high.
- **Regression:** `progression_consistency` opted-out test preserved + new
  disposition/progression integration test.

## S30 — Restored backup containing legacy data

- **Inputs:** backup JSON from earlier schema (v23 or earlier) with weeks
  lacking `sessionStatus`, `setupId`, `equipmentProfileId`, no schedule prefs,
  legacy undated sessions, maybe imported only; restore over current state.
- **Current:** `import-validate`/merge normalizes additive fields, keeps
  unknown legacy sets comparable (unstamped), strips invalid values, preserves
  dates/weeks; restore flow has confirmation/backup; schema normalization.
- **Expected:** restore preserves history; legacy rows remain comparable only
  as legacy (not mixed with stamped gym); baseline reflects dated legacy/imported
  work; undated legacy excluded from calendar (already documented); no fabricated
  readiness/ACWR; provisional/old preferences safe.
- **Recommended action:** 4B–4F any new fields must have import sanitize/default;
  4G round-trip; don't change legacy compatibility.
- **Must remain unchanged:** no data loss, schema v23 compatibility, backup
  before import, explicit restore, demo isolation.
- **Confidence:** high (existing restore suite), extension needed for new fields.
- **Regression:** `tests/phase4_migration.test.js`: 0.38.0 backup + legacy v23
  restore through new goals/events/dismissal defaults; byte-equivalent history.

## S31 — Moved workout (Phase 3 interaction)

- **Inputs:** Thursday Upper Strength moved to Friday via schedule preview+apply;
  today Thursday; next day Friday; session logs Friday; history preserved.
- **Current:** today-card shows rest because `noSession: todayMovedAway`, but
  model/rec/briefing still use Thursday's Programme day? (E1: rec sessionLabel
  Gym Session, mission "Complete today's gym session", card guidance from moved
  plan's advice); On Friday (moved-to day), Home should show the moved workout
  because `scheduledDayForDate` returns `{day:'thu', moved:true}`; need verify
  week.dates/day mapping for logging/coaching.
- **Expected:** Thursday = rest with "Upper Strength moved to Friday"; Friday =
  Upper Strength with moved context; completion under correct day identity;
  no progression loss; schedule undo restores.
- **Recommended action:** 4B `EffectiveDay` is the one owner; route Home,
  recommendation, briefing, today card, weekly review, notification.
- **Must remain unchanged:** preview/apply/Undo, logged sets immutable, fixed
  runs anchors, no silent reschedule.
- **Confidence:** high (E1 reproduced; Friday side needs regression test).
- **Regression:** `tests/effective_day_phase3.test.js` moved-away and moved-in,
  briefing/card/disposition/weekly review consistency.

## S32 — Skipped workout (Phase 3 interaction)

- **Inputs:** Thursday session skipped via schedule skip; today Thursday;
  programme week continues; other sessions normal.
- **Current:** `scheduledDayForDate` null; Home `homeDay` falls back to
  Thursday, `todayMovedAway` false → today card `state: ready` with Upper
  Strength, briefing says complete today's session; weekly review's
  `plannedDayProgress` likely ignores skipped (null) so adherence denominator
  excludes it (good) — Home disagrees.
- **Expected:** today is skipped/rest: "Upper Strength skipped for this week —
  not a missed session"; no training mission/completion demand; no missed
  penalty/progression advance; weekly review agrees; undo restores.
- **Recommended action:** 4B effective-day skip resolution; keep skip metadata.
- **Must remain unchanged:** skip is not missed; no progression advance; undo
  snapshot.
- **Confidence:** high (E2 reproduced).
- **Regression:** skipped-day disposition/card/briefing/weekly review test;
  assert no `complete` copy and no `missed` penalty.

## S33 — Retained week override (Phase 3 interaction)

- **Inputs:** athlete used finish "keep changes" for remaining weeks, removing
  Thursday lifts / replacing exercise; `program.weekOverrides[week]` present;
  Home on Thursday; weekly review.
- **Current:** engine/scheduler use `dayBlueprintForWeek`, but Home
  recommendation/briefing/today card read `program.days` base (E6 reproduced:
  override Rest still card ready/Upper Strength). Weekly review
  `plannedProgress` passes base `plan.days` and includes an overridden Rest day
  in adherence (E7 reproduced: 2/4=50% instead of 2/3=67%).
- **Expected:** override is the effective blueprint everywhere: if rest →
  rest/skip no session; if changed title/lifts → briefing/card/preview show it;
  progression uses override; adherence/preview align; base template unchanged
  for other weeks/future occurrences as designed.
- **Recommended action:** 4B effective blueprint in EffectiveDay; 4C ensure
  progression's history target uses override (engine already does); 4F weekly
  review passes effective blueprint.
- **Must remain unchanged:** completed weeks untouched, template vs per-week
  scope semantics, Undo/snapshot.
- **Confidence:** high (E6 reproduced).
- **Regression:** `tests/effective_day_phase3.test.js` override rest/title/
  exercise; weekly review + progression target alignment.

## S34 — Applied deload week (Phase 3 / existing deload interaction)

- **Inputs:** athlete applies a deload to current build week (`deloadApplied`
  or programme `deload:true` with label "Recovery week"); tests plan targets,
  today session, progression next slot.
- **Current:** `resolveProgramPhase` isDeload true; recommendation phase
  deload returns keep-light; Hybrid Score config isDeload true; but
  `resolveNextProgressionSlot`/TI1/adaptive label checks miss `deloadApplied`/
  flag → still project next slot **and prescribe a 62.5 kg load increase** from
  a 60 kg prior session (E5/E5b reproduced); `stall-list`/strength-insight
  label regex also miss.
- **Expected:** one deload truth across recommendation, briefing, card, risk
  copy, Hybrid Score, progression/holds, stall list; no push; lighter
  prescription obeyed; after week ends progression resumes from last comparable
  session.
- **Recommended action:** 4B/4C consolidate via phase resolver; delete regex
  duplicates; add `plannedDeload` or pass phase flag; tests.
- **Must remain unchanged:** deload applied data, plan preview/Undo, no double
  return reduction, exercise prescription unchanged by coach.
- **Confidence:** high (E5/E5b reproduced).
- **Regression:** `tests/deload_consistency.test.js` both flag+label and
  applied scenarios across recommendation/briefing/progression/stall.

## Coverage summary

| Requirement from brief | Scenarios |
|---|---|
| Beginner / experienced / hybrid / no wearable / Garmin | S01–S05 |
| Incomplete / stale / poor sleep / deload readiness / fatigue+progression | S06–S10 |
| Rest / completed / missed / shortened / substitution / gym switch | S11–S16 |
| Two weeks / six weeks / plateau / single failed / repeated fail / rep progress | S17–S22 |
| Heavy squats/long run / intervals after lower / event / high endurance volume | S23–S26 |
| Imported duplicate / Garmin strength+native / toggle off / restored legacy | S27–S30 |
| Phase 3 moved / skipped / retained override / applied deload | S31–S34 |

All 34 are deterministic synthetic specifications; none requires real athlete
data, network, credentials or a physical device. In 4A the executed subset is
the repro fixture suite only: baseline bypass (A1), deload push (B1/B2), unused
verdict (C1), recovery-context exclusions (D1), Garmin sleep gap (D2), load-only
escalation (D3), moved/skipped/adapted (E1/E2/E3), cross-gym progression (E4),
deload flagged/applied progression outcomes (E5/E5b), week override on
Home/briefing/card (E6), and weekly-review override adherence (E7). All other
scenario rows remain unexecuted specifications until converted to tests.
