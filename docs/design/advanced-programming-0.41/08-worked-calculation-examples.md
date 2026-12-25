# 08 — Worked calculation scenarios

All examples use synthetic dates, loads and athlete profiles. Defaults referenced here are the **PROPOSED** rules in [`07-progression-calculation-specification.md`](07-progression-calculation-specification.md) unless a current-baseline note says otherwise. Every example is intended to become a deterministic regression fixture (see [`11-regression-test-specification.md`](11-regression-test-specification.md)). Display weights are kg; canonical storage is kg. Equipment plate setup assumed unless stated: 20 kg bar, plates 25/20/15/10/5/2.5/1.25 kg per side, unlimited; 2.5 kg default step. “RIR unrated” means no valid RPE/RIR entry, which is neutral, not 0 RIR.

---

## 1. Bench press — 105 kg × 5,5,4,4, target 4 × 5, 2.5 kg step, long-term goal 120 kg × 5

**Inputs:** Program activation `A`, day Mon (same day/slot), exercise `Barbell Bench Press`, prescription 4 working sets × fixed 5 reps, policy Double (inherited program), goal focus `strength`, no target effort range, increment 2.5 kg, same setup/environment (Commercial gym, bar+plates), session finished `2026-12-18`. Performed sets: 105×5, 105×5, 105×4, 105×4; RIR unrated. Destination date `2026-12-20`.

**Evidence validation:** 4 of 4 prescribed sets completed, finished, uniform weight 105 kg, same shape/basis/calc cohort, setup/environment match, finished session, target `tr=5` matches. Comparable. Effort unrated (neutral).

**Calculation:** `minReps = 4`, `targetHigh = 5`, `allHit = false`, `hardEffort = false`, `stalled` false. Double rule: not all sets reached top → keep load 105 kg, next rep target = `min(5, 4+1) = 5` on every working set. No load step/rounding this session.

**Expected output:** action `increase-reps`; per-set target 105 kg × 5 for sets 1–4; requested/applied load 105/105 kg; confidence low (effort unrated, otherwise complete); rule `double/rep-increase`; no rounding change.
**Current baseline comparison:** `evaluateProgressionDecision` returns `rep-up`, weight 105 kg, reps 5, rationale “Your lowest set was 4 reps at this weight. Aim for 5 next time.” Matches.

**Explanation:** “Last time (18 Dec): 105 kg × 5, 5, 4, 4 — 2 sets were short of 5. Keep 105 kg and aim for 5 reps on every set. Long-term goal 120 × 5 is not used to jump the load; the next step is 107.5 kg only after every set reaches 5.” (Goal progress appears as context only, never as a fabricated ETA.)
**Fallback:** If any failed set is marked failure or ≥ half rated sets are RIR ≤1, guard holds 105 kg and repeats the achieved minimum/target (no load increase). If the latest session is unfinished/partial, no change until finished. If the next session hits 4×5 at 105 with effort allowed → load-up to next plate-buildable 107.5 kg × 5. If plates cannot build within 2.5 kg → hold with equipment explanation. Three such misses over 14–56 days triggers stall review (§13).

---

## 2. Squat — 120 kg × 5,3,3, target 3 × 5, long-term goal 140 kg × 5

**Inputs:** Back Squat, prescription 3×5, policy Double, performed `2026-12-18`: 120×5, 120×3, 120×3, finished, unrated effort, same setup/environment; destination `2026-12-20`; increment 2.5 kg.

**Calculation:** `minReps=3`, `targetHigh=5`, `allHit=false`, not hard. Double: hold 120 kg; next rep target = `min(5, 3+1)=4` on every set (the weakest set determines the next target; 5 is not reached by the first set alone).

**Expected output:** action `increase-reps`; 120 kg × 4 for all three sets.
**Baseline:** `suggestProgression` returns `rep-up`, 120 kg, 4, “Chase 4 reps at 120 before adding load.” Matches current behavior.

**Explanation:** “Last time: 120 kg × 5, 3, 3. Not every working set reached 5, so keep the load and build the weakest set: aim for 4 reps on all three sets. Add 2.5 kg only after every set reaches 5.”
**Fallback:** If configured policy is `linear`/“repeat target” instead of Double, output is maintain 120 × 5 until all three hit 5. If hard effort/failure, hold 120 and repeat the achieved minimum/target; if recovery caution, hold even if target met. Long-term 140 × 5 is displayed as goal context only, not a jump.

---

## 3. Dumbbells capped at 30 kg

**Inputs:** Dumbbell Bench Press, policy Double, per-hand ladder `[10,15,20,22.5,25,27.5,30]` kg, basis Each, target `3 × 8–12`, performed 30 kg × 12,12,12 (all sets hit top of range), finished, unrated effort, same setup/environment; destination next session.

**Calculation:** All anchors reached top of range → rule requests one next owned rung above 30 kg. `nextEquipmentStep(30, 2.5, ladder)` returns `null` (ladder ends at 30). No fabricated 32.5 kg. Policy `atEquipmentCap` default `hold`.

**Expected output:** action `maintain` (outcome `equipment-cap`); target 30 kg × 12 (range top); `requestedLoad` 32.5 kg blocked; `appliedLoad` 30 kg; explanation names the 30 kg ceiling; no increase.
**Fallback / alternatives:** Configured `atEquipmentCap:'repProgression'` may prescribe 30 kg × 13 with explanation/cap (off by default); or add a heavier dumbbell to the setup ladder; switch to a heavier machine/barbell variation; change policy/rep range. **Baseline:** adaptive returns hold, 30 kg, “No available equipment step above 30 kg. Keep the load and repeat 8 reps.” (It names the targetHigh incorrectly as 8 for range 8-12 in some messages; proposed copy names the actual target/reps top 12 and the cap.)

---

## 4. Dumbbell increments of 2.5 kg per hand

**Inputs:** DB Bench Press, per-hand ladder includes `25, 27.5` kg; basis Each; target `3 × 8`; previous finished session 25 kg × 8,8,8; effort RIR 2 on all sets; increment 2.5 kg per hand; policy config `stepGuard:'absolute'` (or owned ladder authoritative). Destination next session.

**Calculation:** All sets hit target 8; no hard effort; next owned rung 27.5 kg = +2.5 kg per hand (+10%). Under `absolute` guard, allowed. Volume note: because basis `Each`, total tonnage for 3 sets = `3 × 27.5 × 8 × 2 = 1,320 kg` vs `3 × 25 × 8 × 2 = 1,200 kg`; e1RM stays per-implement (per hand), never doubled. The weight stored is per dumbbell 27.5 kg with basis `each`, not 55 kg total.

**Expected output:** action `increase-weight`; 27.5 kg × 8 for 3 sets (per hand); requested/applied 27.5/27.5; explanation includes “+2.5 kg per hand; total volume counts both dumbbells, progression compares per-hand load.”
**Current baseline / fallback:** Existing adaptive applies a ratio guard: 25→27.5 kg is 10% compound (allowed); 20→22.5 kg would be +12.5% and held with “above the usual 10% guide” even though 2.5 kg is the configured/owned step. Proposed configurable `stepGuard` (`legacy-ratio` default for migrated legacy policy; `absolute` for explicit owned-step policy; `total-load-ratio` for weighted calisthenics) lets the athlete choose. If guard blocks, action `maintain`, 25 kg × 8, alternatives stated; never silently jumps.

---

## 5. Commercial gym machine increments

**Inputs:** `Cable Row`, active equipment profile Gym A, machine stack ladder `cable_row = [40,45,50,55,60]` kg; target `3 × 10`; performed 50 kg × 10,10,10 finished, effort RIR 2; policy Double, step 5 kg (stack owned ladder overrides global 2.5 kg step because rung spacing is the available equipment).

**Calculation:** All hits at top; next owned rung above 50 is 55 (not 52.5, since stack has no 52.5 kg setting). Requested step 5 kg; applied 55 kg; guard 50→55 = +10% compound (within legacy reference, and owned rung allowed).

**Expected output:** action `increase-weight`; 55 kg × 10 × 3; rounding record `{requestedKg:50, nominalStepKg:5, appliedKg:55, rule:'owned-machine-stack', rungIndex:3}`; explanation “Owned machine stack next weight 55 kg (5 kg step).”
**Fallback:** If stack max is 50 and ladder ends, action `maintain` 50×10 with equipment-cap explanation; if stack has 2.5 kg spacing and next rung 52.5, output 52.5; if user changes machine/profile, cross-machine loads are not compared (see §6).

---

## 6. Different machines with incomparable loads

**Inputs:** `Cable Row` at Gym A (`eqp_gym_a`, machine Cable Row A) performed 50 kg × 10×3 finished; next destination is Gym B (`eqp_gym_b`) with its own Cable Row station/stack; both sets stamped with respective `equipmentProfileId` (and potentially different setup profile); policy environment filter strict (default proposed).

**Calculation:** Evidence builder requires same environment profile for stamped rows. Prior occurrence stamped Gym A ≠ destination Gym B → excluded as incomparable (counted in excluded evidence). No comparable prior for Gym B → baseline/insufficient evidence.
**Expected output:** action `insufficient-evidence`/`baseline`; plan target displayed 3×10 with **no suggested load** (blank weight field / “Use previous values” hidden or labelled as different gym; or reference with explicit “Gym A 50 kg — not comparable”); explanation “Last Cable Row was at Gym A (different machine/stack). Different equipment is treated as a new baseline; choose a starting load.” After the first Gym B session, its own baseline and progression apply. If prior rows are legacy unstamped, policy default treats them as legacy reference only (lower confidence) or strict baseline; if athlete chooses policy `allow-legacy`, they may use as a low-confidence reference but never compare stamped A vs stamped B.
**Current baseline comparison:** 0.40 logger previous-values panel filters environment, but progression evaluator did not; probe `machine_cross_environment` recommended 55 kg at Gym A from Gym B's 50 kg. Proposed fixes this across all surfaces and adds profile/machine identity to explanation.
**Fallback:** If athlete switches to Gym A profile (even temporarily for the session), Gym A history becomes comparable; environment resolution uses session profile on destination date (preview and cockpit use the same). Machine setup mismatch (different setupId) is likewise separate bucket.

---

## 7. Bodyweight pull-ups

**Inputs:** `Pull-Up`, load mode bodyweight, target `3 × 8–10`, policy `bodyweight` (Double rep rule), performed 3 × 10 completed, finished, RIR unrated, bodyweight 80 kg (context only, never stored as external load), same bar/setup.

**Calculation:** All sets hit range top 10; no external load to increase; default bodyweight policy continues rep progression above range top by +1 (within policy ceiling default 20 reps) or awaits configured transition to weighted. Volume tonnage = 0 (body mass is not external load); working sets = 3; records: no rep-load PR/e1RM (bodyweight mode excluded; hold/carry only if timed/distance), muscle credits 3 sets; session RIR sRPE uses effort if provided.
**Expected output:** action `increase-reps`; target 3 × 11 reps (bodyweight); explanation “All sets reached 10 reps. No external load on bodyweight pull-ups; build to 11 reps or add external load via a weighted setup when you choose.”
**Fallback:** If policy is `manual`/`weighted-calisthenics` transition disabled, maintain 10 reps; if 11 would exceed policy ceiling, maintain with explanation; if last session was assisted/weighted setup, different setup bucket → baseline; never add bodyweight as kg to `w` or e1RM.

---

## 8. Weighted pull-ups

**Inputs:** `Weighted Pull-Up` (setup: added load, ladder `[0,2.5,5,7.5,10,12.5,15]` kg added), bodyweight 80 kg known in bodyweight log, target `3 × 5` at added 10 kg, performed 10 kg added × 5,5,5 finished, effort RIR 2, same setup.

**Calculation:** All sets hit 5; next added rung 12.5 kg (+2.5 kg). Total system load 80+10=90 → 80+12.5=92.5 kg (+2.78%), not 25%. Policy `weighted-calisthenics` with `stepGuard:'total-load-ratio'` (or `absolute` owned step) allows; requested added 12.5, applied 12.5; bodyweight snapshot recorded in prescription/session evidence (80 kg) for ratio/display.
**Expected output:** action `increase-weight`; “Added 12.5 kg × 5 (total ~92.5 kg incl. 80 kg bodyweight)”; volume tonnage counts added load only (3×12.5×5=187.5 kg; body mass never external tonnage); e1RM records added load per eligible weighted rep set? Policy: weighted-added-load sets use added load as external load for e1RM/records if the exercise has explicit weighted setup and calc model; bodyweight not counted as external; label clear. Explanation includes added load vs total context.
**Current baseline comparison / fallback:** Current adaptive treats 10→12.5 as +25% of added load and holds with `equipment-step` (probe `bodyweight_weighted_assisted`). Proposed configurable guard fixes this when bodyweight known/total-load or absolute. If bodyweight unknown and policy is `legacy-ratio` → hold 10 kg × 5 and explain; if no rung above 12.5 available at chosen increment -> equipment/increment fallback; if athlete can only add 1.25 kg microplates, configure ladder/setup.

---

## 9. Assisted pull-ups

**Inputs:** `Assisted Pull-Up`, load mode assisted, band/assist kg 20 kg, target `3 × 8`, performed 20 kg assist × 8,8,8 finished, RIR 2, same setup; policy `assisted` (Double reps, reduce assistance step default 2.5 kg or configured band ladder L=10/M=20/H=30 with step L→M→H→none).

**Calculation:** All sets hit 8; reduce assistance by next step: 20 → 17.5 kg (or band M→L if band mode; if using band-only, H→M/L→none). External volume = 0/effective load excluded from e1RM; working sets 3; reps recorded; progression action reduce-assistance.
**Expected output:** action `reduce-assistance`; target assist 17.5 kg × 8 × 3; summary “Assist 17.5 kg × 8”; explanation “All sets reached 8 reps with 20 kg assistance. Reduce assistance one step and repeat 8 reps.”
**Fallback:** If assist already 0 and all hit → `increase-reps` (e.g. 9 reps) per existing behavior; if hard effort/failure → hold assist 20 kg and repeat target; if setup changes from band to kg assist or different assist machine → setup/environment bucket separate baseline, never carry assist across; if assist cannot step below 0 → reps. Records/e1RM: assisted rep records not issued (consistent with current records bodyweight/assisted exclusion).

---

## 10. 8–12 rep double progression

**Inputs:** Accessory lift (e.g. Cable Row or Dumbbell Row), target `3 × 8–12`, policy Double, step 2.5 kg, performed `60 kg × 12, 11, 10` finished, unrated/neutral effort, same setup/environment.

**Calculation:** `targetLow=8, high=12, minReps=10`, `allHit=false` (10 < 12). Next rep target = `min(12, 10+1) = 11` on all sets; hold 60 kg.
**Expected output:** action `increase-reps`; target 60 kg × 11 × 3.
- Next session if `60 × 12,12,12` all hit top → action `increase-weight`, target 62.5 kg × 8 × 3 (reset to range low).
- If `60 × 12,12,11` → action `increase-reps`, target 60 kg × 12 × 3 (still not all top).
- If `60 × 12,12,12` but last set failure/RIR0 → hold 60 kg × 12 (no load-up).
**Explanation:** “Weakest set was 10 reps at 60 kg; keep the weight and aim for 11 reps on every set. Load increases only after all three sets reach 12, then reset to 8 reps.”
**Fallback:** If the most recent session was a different rep range or machine setup, no comparison (new baseline); if rep target unsupported prose, `insufficient-evidence`; if configured `linear` policy, load-up only when all 12; if `rep-first` explicit range, cap at 12 (no chasing 13/14).

---

## 11. Top set followed by percentage back-offs

**Inputs:** Barbell Back Squat, policy `top-set-backoff`; top set class `top`, load `{kind:'trainingMaxPercent', percent:87.5}` from TM 120 kg, reps fixed 5, rest 180s, progression anchor; 3 back-off sets class `backoff`, load `{kind:'percentOfSet', refSetId:top, percent:85}`, reps fixed 5, rest 150s; back-offs support only (`progressionRole:'support'`); setup/environment Gym A; performed `2026-12-18`: top 105 kg × 5, back-offs 90 × 5,5,5 (rounded 85% of 105 = 89.25 → nearest 2.5 = 90), RIR 2 on top, RIR 2/3 back-offs; finished.

**Calculation:** Resolve TM 120 kg (active record effective ≤ date, same exercise/setup/environment) → 87.5% = 105 kg (plate-buildable 105). Back-off 85% × 105 = 89.25 kg → nearest plate-buildable 90 kg. Evidence: top anchor completed 5/5 at 105, effort RIR2 in strength no-target policy (neutral/on-target if target RIR1-2; supply target if configured); back-offs support complete at 90. Top hit + effort not hard → next top load = 105 + 2.5 = 107.5 kg (plate-buildable; 20 + 43.75/side = 25+15+2.5+1.25 = 43.75). Next back-offs recalc 85% of next top 107.5 = 91.375 → nearest 2.5 kg = 92.5 kg (if policy rounding nearest owned plates/increment; if "round down" option configured → 90 kg; state policy `rounding:'nearest'` here). Reps reset/stay at 5 (top fixed target; back-off fixed 5). Volume accounting: top counts 1 at 105×5=525 kg; each back-off 1 at 90×5=450 → total 1,875 kg; all 4 working sets; PR/e1RM eligible for top and back-offs (weighted rep sets within bounds) — top is likely best set; progression anchor only top.

**Expected output:** action `increase-weight`; target top 107.5 kg × 5 (anchor); back-offs 92.5 kg × 5 × 3; rounding records for both (top +2.5, backoff 89.25→90 current and 91.375→92.5 next); explanation “Top set 105×5 reached 5 at RIR 2; add 2.5 kg. Back-offs are 85% of the new top target → 92.5 kg after plate rounding.” If next target TM cycle instead configured (`mode:'training-max-cycle'`): TM 120→122.5 after completed cycle; next week's top = 87.5% of 122.5 = 107.1875 → nearest 107.5, backoff 85% = 91.11 → 90? nearest 92.5? Check 107.5×0.85=91.375→92.5. Show both policy choices explicitly.
**Fallback:** If top set missed 5 (e.g. 4) → hold 105, next top target 5 (Double logic), back-offs next remain 85% of held top 105 = 90; if top set failure/RIR0 → hold 105; if top hit but back-offs missed/hard and policy `anchorScope:'topAndBackoffs'` configured → hold/no increase; default top-only advances top while reporting back-off misses in evidence (configurable). If TM missing → `needs-input` “Set training max for Back Squat” (never 0 kg or guessed 1RM). If back-off % reference set missing/ordered after → validation error. Baseline 0.40 J&T supports T1 top/backoff labels and block-2 live % of entered top-set weight, but TM-based Block-1/T2a loads are not wired (probe `jt_training_max`).

---

## 12. Failed AMRAP targets

**Inputs:** Policy `training-max` (5/3/1-style original recipe, not copied program text): TM 120 kg; week 1 top set class `top` load 85% TM (102 kg → nearest 2.5 = 102.5 kg), reps `{kind:'amrap', min:5, cap:10}`, effort no target, back-offs not included here; performed `2026-12-18`: 102.5 kg × 4 reps (below min 5), RIR 0 (or failure flag true), finished; same setup/environment.

**Calculation:** AMRAP anchor value 4 < `min` 5 → missed. Failure/hard effort (RIR0/failure valid) also triggers hard guard. No load increase, no TM update. Action maintain/repeat, target 102.5 kg × min 5 next time (do not reduce load on a single miss unless configured; current adaptive holds on hard effort); if repeated miss 3 comparable sessions over 14–56 days → stall/plateau review/reduce per §13. If 4 reps but no failure flag/RIR unrated → still a miss (< min), action maintain/repeat 102.5×5, low confidence/no hard adjustment; no TM change. Successful contrast: 102.5 × 7 reps (≥min 5, below cap 10), RIR 1, policy `amrapAdvance:'cycle'` or `min`: if policy says advance on meeting min and effort allowed → next load one step 105 kg (or TM update +2.5 for next cycle after all main sets/cycle completed; preview/apply rule); if policy requires `min+?`/cap, action maintain/repeat until threshold; explanation names observed reps, min, cap, effort, policy. If 12 reps > cap 10 with RIR0 → logged full work/volume; progression capped per policy (`cap` limits automatic increase; no extra jump); explanation “AMRAP exceeded cap; no additional automatic increase.”

**Expected output:** failed: action `maintain`/`repeat-session`, target 102.5 kg × 5 (AMRAP min), no TM update, confidence low for unrated/no hard flag or moderate for failure flag, rule `amrap-miss`, evidence records 4 reps vs min 5; fallback hard guard hold + stall review if repeated. **Fallback:** If target AMRAP has no numeric min/cap or unsupported prose, `insufficient-evidence`; if athlete logged reps as working not AMRAP, use ordinary fixed/range rule; if missed because no set reached bottom of range and policy allows ease-off (Boostcamp-like), optional `onMiss:'easeLoad'` policy may compute reduced load via e1RM estimate—**off by default** (requires explicit config and explanation; not implemented in 0.41 core).
**Baseline:** Most catalog AMRAP strings (`5/3/1+`, `3×8-12+`) are not parseable by `progressionRepRange`; TI1 returns unsupported; new structured `amrap` target fixes this. `type:'F'` alone does not define AMRAP target min/cap.

---

## 13. Multiple consecutive stalls

**Inputs:** Dumbbell Bench Press (or Bench), target `3 × 5` at 100 kg (or 100 kg barbell), policy Double, step 2.5 kg; three latest finished comparable sessions on `2026-11-27`, `2026-12-04`, `2026-12-11` (span 14 days), each `100 kg × 5,4,4`; same load/basis/convention/setup/environment; e1RM (Epley: 100×(1+4/30)=113.3) identical across all three (no >1% improvement); destination `2026-12-15`; first scenario effort unrated; second scenario latest session has RIR 1 on ≥2 sets/half sets or failure flag.

**Calculation:** Stall detector: 3 latest comparable misses, no anchor meets 5, span 14–56 days, same load/basis/convention, latest e1RM ≤ previous best ×1.01 → repeated stall true (stallSpan 14). Unrated effort → action `reduce-volume`/`review-volume`, target 100 kg × 5? Spec §D7 says without hard effort/fatigue → `reduce-volume`/maintain and review; choose `reduce-volume` advisory: target 3×5 maintain load 100, recommendation “Keep load; review volume/recovery; consider reducing one set or deload preview” (target set count unchanged unless athlete applies). Hard effort/fatigue scenario → action `reduce-weight` one equipment step down: nearest plate-buildable <100 within 2.5 step = 97.5 kg (20 + 38.75/side = 25+10+2.5+1.25), target 97.5 kg × 5 × 3; explanation names 3 sessions, dates, load, misses, effort/failure reason; no auto deload. If no lighter rung/plate available → action `reduce-volume`/review with explanation. If within those 3 sessions reps improved e.g. 4→4→5 on at least one anchor? `min` improved 4→5 would not be a miss (if all sets hit 5) or if min 4→5 on one set but another still 4, repeated miss guard requires no progress? Define progress = min value increased or e1RM > previous best ×1.01; if min improves, `progressed=true` so not a stall; action rep-up/chase remaining; explanation acknowledges progress. If a single miss only (one session) → no stall; action rep-up 5 at 100.

**Expected output:** unrated: action `reduce-volume`/`maintain` with `ruleId:'repeated-stall'`, evidence sessions 3, span 14 days, action explanation; hard/fatigue: `reduce-weight` 97.5×5, confidence moderate. **Fallback:** If latest session is not finished/partial/different target/setup/environment, stall detection excludes it (no stall); if configurable policy threshold differs (e.g., 4 misses/21 days), use policy values with explanation; no automatic deload/TM change.

---

## 14. Returning after two weeks away

**Inputs:** Last app-origin completed strength session `2026-12-01` (Bench 100 kg × 5 × 4 finished, target 4×5 hit, clean, not adapted); no sessions until destination `2026-12-16` (15 days); policy Double; return thresholds 15/42 (`PROGRESSION_RETURN`); target next session 4×5; no deload; recovery neutral.

**Calculation:** `daysBetween('2026-12-01','2026-12-16')=15` → `progressionReturnStage(15)='ease-back'`. Return guard precedes policy. Target: keep last comparable load 100 kg, rebuild reps from range low (fixed target 5 stays 5; if 8–12 range then low 8); no load increase even though prior hit target. Action `resume`/hold with ease-back adjustment; explanation “15 days since your last logged session. Keep 100 kg and rebuild from 5 reps (or range low); progression is unchanged and resumes when you're back.” If gap were 14 days (Dec 15): stage normal → policy applies normally (if prior 4×5 at 100 hit, load-up 102.5×5). If gap 42+ days (e.g., Jan 12+ from Dec 1): stage restart → action `resume`, no automatic increase; ask choose starting load; optional return preview choices (reduce weight/sets/lighter session/repeat week/manual) can be applied explicitly with preview/Undo; no auto rewrite.
**Expected output:** 15 days: `resume`/hold 100 kg × 5 (no increase); 14 days: normal policy; 42+ days: resume/choose load. **Fallback:** If no app-origin history/imported-only → return analysis says imported records alone not proof of break, no reduction; if planned deload already covers week → do not double reduce; athlete can override “resume unchanged” recorded.
**Current baseline comparison:** `progressionReturnStage` probe returns 14 normal, 15–41 ease-back, 42 restart; matches. Current engine/session preview differs in whether return signal is passed to preview; unified recommendation fixes.

---

## 15. Reduced training during illness

**Inputs:** Last normal/comparable session `2026-12-01`: Bench 100 kg × 5 × 4 hit target. Athlete has self-declared reduced context on `2026-12-04`, `12-08`, `12-12`: each marked `reducedTraining:true` with reason `illness` (no medical inference, just user context) and logs lightweight 60 kg × 5 × 3. Next normal session `2026-12-16`; athlete does not mark it reduced.

**Calculation:** The evidence builder excludes sessions marked `reducedTraining` from progression anchors; they remain in history, volume, notes and load/recovery context and display a `Reduced` badge. Last clean comparable evidence remains Dec 1 (15 days before Dec 16), so return staging uses last clean session = ease-back; no progression evidence comes from the light 60 kg sessions. Target: hold last clean load 100 kg and rebuild 5 reps (or range low); explanation: “Three sessions marked reduced (illness) were not used to set progression. Ease back from your last normal session: 100 kg × 5. Choose a lighter load with the Return sheet if needed.” If the athlete keeps marking sessions reduced, they stay excluded; when they mark normal, ease-back/restart is computed from the last clean date. If the athlete never marks sessions reduced, the system cannot know illness; lower-load sessions with target mismatch are treated as uncomparable/insufficient rather than load-up, and the UI offers an optional “Reduced session” control without requiring a reason. No diagnosis is inferred from notes.
**Expected output:** action `resume`/ease-back at 100 kg × 5; session evidence lists reduced sessions excluded (`reason:'reduced-session'`); no load increase from 60 kg. **Fallback:** If the athlete used an existing manual override, time adaptation or Return lighter-session action instead of the new marker, those existing flags mark the session adapted/return and it is excluded under the same policy; an explicit override may use the suggestion for one session with confirmation, without changing policy/history. If the break from last normal exceeds 41 days (42+) → restart stage; choose starting load. This is not a medical diagnosis.

---

## 16. Deload completion

**Inputs:** Program week 4 planned deload; previous normal week 3 session `2026-12-08`: Bench 4×5 at 100 kg all hit target, finished, RIR 2, clean; week 4 deload rule configured `volume halve` + `load −10%` (proposed) or legacy `halve sets only`; deload session `2026-12-15`: 2×5 at 90 kg (rounded 90 = 100−10%, plate-buildable), finished. Destination week 5 normal `2026-12-22`; no recovery caution.

**Calculation:** During deload week: phase resolver says deload → no progression increase; deload sets resolved from pre-deload prescription by rule (legacy: 4 sets → 2 sets; new rule: 4→2 sets and load 100→90 after nearest plate rounding; or load rule none if configured). Deload session is marked deload-context and excluded from normal progression anchors by default. After deload: policy resumes from last clean normal evidence (`2026-12-08` 4×5 at 100 hit) under configured `afterDeload:'resume-progression'`; Double gives load-up 102.5 kg × 5 × 4; explanation: “Deload week completed (2×5 @90). Deload work is not used to set the next load; your last normal session 4×5 @100 kg earned the next step 102.5 kg × 5.” If after-deload option is `resume-same-load`, target 100 kg × 5 × 4; explanation names policy.
**Expected output:** week 5 target 102.5 × 5 × 4 under resume-progression (or 100×5 under resume-same-load); deload session not counted in stall/progression; rolling load/recovery history still includes deload for readiness; if recovery caution high/watch at week 5 → recovery hold converts to 100×5 with explanation. **Fallback:** If week 4 deload was only partially completed, week 5 still follows policy from last clean normal evidence? Partial deload shouldn't be progression evidence; if athlete missed deload entirely and returns after 14 days from week 3 (Dec 22 = 14 days normal): normal policy load-up 102.5? If gap >14 -> ease-back; no double deload. If deload was planned but athlete never logged any sets, plan phase still deload/hold when opening that week; next week normal. If prior normal session had missed/hard effort, no load-up; hold. Current baseline legacy halves sets only and no load reduction, and planned deload phase resolves globally; proposed configurable rule adds optional load reduction with preview, no silent write.

---

## 17. Missed workouts

**Inputs:** Planned strength sessions Dec 1 Mon (completed Bench 4×5 @100 hit), Dec 8 Mon (missed/skipped via schedule), Dec 15 Mon (not logged), next session Dec 22 Mon; activation/plan unchanged; no deload; target Bench 4×5; policy Double.

**Calculation:** Missed sessions add no evidence and never advance progression; schedule `skipped` metadata doesn't alter exercise history. Next destination Dec 22 vs last completed Dec 1 = 21 days → return stage `ease-back` outranks policy. Target hold 100 kg × 5 (range/fixed) rebuilding; no load-up from Dec 1's hit (because return guard precedes policy). If Dec 15 had been completed (14 days after Dec 1) with normal target, normal policy could apply; after missed week but completed Dec 15, Dec 22 (7 days since Dec 15) uses Dec 15 evidence. Missed count itself does not trigger deload/stall; no fake data. If scheduled session moved to a different date and completed, evidence uses actual stamped date; if skipped and plan auto-shifts remaining days, no progression step for skipped occurrence.
**Expected output:** Dec 22: action `resume`/ease-back hold 100 kg × 5; explanation “21 days since last strength session; missed sessions do not advance progression. Ease back at 100 kg × 5.” If actual gap <15 days (e.g., missed one session then trained after 13 days) normal policy can increase after a clean prior hit. **Fallback:** If athlete wants immediate resume, override recorded; if gap ≥42 days restart choose load; planned deload week overrides (no double). Current baseline `strength-insight` missed-session coaching and return staging exist but missed logic is not an input to load progression except date gap; proposed recommendation includes missed history as an evidence note, no rewrite.

---

## 18. Exercise replacement

**Inputs:** Program day originally `Barbell Bench Press` (history 105×5,5,4,4; target 4×5); athlete replaces with `Dumbbell Bench Press` in program (stable blockId maybe retained or replacement event recorded with prior exerciseId + new exerciseId); next session DB Bench target `3 × 8–12`, no history for DB Bench setup; plan-level action no completed sets for that block yet.

**Calculation:** New exercise identity (`dumbbell_bench_press`) has no comparable history (existing bench history does not transfer). Baseline: action `insufficient-evidence`/baseline, no suggested load (or conservative starting load if athlete enters/plan has starting load; replaced plan's old starting load should not silently carry if different load mode; explicit copy not automatic); target plan 3×8–12; explanation “Replaced Barbell Bench Press with Dumbbell Bench Press. Different exercise/equipment: no comparable history; today sets your baseline. Old bench history/PRs remain unchanged.” If a substitution occurs during an unstarted session (`origin:'swap'`, link `replaces: Barbell Bench Press`): substituted row has its own exercise identity; progression for the original program lift does not count the substitute as the original; original bench next session remains based on bench history; substitute DB Bench baseline/progresses on its own. When editing historical saved workout to replace exercise, draft/correction applies only to performed record and restamps PRs; doesn't retroactively change program prescription.
**Expected output:** action baseline; weight blank/“Choose starting load”; no comparison to 105; explanation names old/new IDs/equipment; PR/history unaffected for old exercise. **Fallback:** If athlete changes back to Barbell Bench Press in same setup/environment and same activation, bench evidence returns (with gap-based return guard if >14 days); if a replacement uses same exercise identity + different setup, setup bucket separate baseline; if athlete chooses “Use previous values” from another exercise, explicit UI action with warning, not automatic.

---

## 19. Time-limited workouts

**Inputs:** Planned session 60 min: Bench 4×5 @100 (anchor, 3 min rest) + accessories; athlete has 20 min → Fit to time 20 preview: drops two accessories and trims Bench to 3×5? Example A: bench anchors trimmed from 4 to 3 sets; marks session `adapted:true`, original prescription snapshot preserved (`prescribedSets:4`, `adaptedSets:3`). Athlete completes 3×5 @100, finished. Destination next normal bench session.

**Calculation:** Default `adaptedEvidence:'exclude'` (conservative; session marked adapted) → adapted session not progression evidence; next target uses last clean normal evidence (before workout date). If no earlier clean normal session → baseline/insufficient. Action maintain/repeat target from last clean evidence; explanation “Time-limited adapted session (bench 3 of 4 prescribed sets) is not used as progression evidence; next normal session keeps the 4×5 target.” Volume/working sets actual 3 sets counted in session history/analytics with Adapted badge; missing set does not count as failure/stall. If example B: time adaptation only removes accessories, all four Bench anchor sets completed at 105×5 (target 4×5 hit) and policy configured `adaptedEvidence:'anchors-intact'` → anchors complete at target and no anchor reduction → comparable with `adapted-context` note; if clean/effort allowed, action load-up 107.5×5; if default `exclude`, maintain 105×5 target and explanation; configuration clearly shown in policy/explanation. Time adaptation never increases intensity; no progression from partial/trimmed anchors.
**Expected output:** default: maintain/repeat 4×5 @100, no increase; with anchors-intact configured and only accessories removed: load-up 107.5×5; history shows adapted metadata; no penalty/stall. **Fallback:** If impossible window (below minimum), no adaptation applied, session stays as planned; if athlete cancels adaptation, normal session; if time-limited session had failure/partial required anchor, exclude; if later normal session repeats target and hits → progress normally.

---

## 20. Program changes

**Inputs:** Program A activation `A1`: Bench 4×5 @105 history completed 105×5,5,4,4 (or all hit). Athlete activates Program B (new activation `B1`) with Bench 4×6/different prescription. Later maybe edits Program B's bench target after completing sessions; or returns to old Program A activation.

**Calculation:** Progression evidence is scoped to activation+program (`A1` vs `B1`). New activation B has no comparable bench history → baseline for B's first bench session; plan target shown, no auto-load from A (previous performance may appear as read-only source-labelled reference; explicit “Use previous values” only). PRs/e1RM/history remain all-time across programs and readable in History/Progress; switching archives old numeric weeks under `arch:<A1>:<n>` without data loss. If Program B's bench target is later edited from 4×6 to 4×5, old B sessions carry a 4×6 snapshot → target mismatch, so they are not comparable to the new 4×5 target; new baseline applies while history stays visible. For resumed activation A1: policy evidence remains A1-scoped and must match the current prescription/target; return staging uses the athlete's last app-origin strength session from any program so recent training in B prevents a false detraining/ease-back message. If recent B training exists, A1 evidence is used when target/setup match, with lower confidence/staleness context if old; if there has been no strength training in any program for 15–41 days → ease-back, >41 days → restart. This deterministic rule is added to §07 as proposed.

**Expected output:** B first bench: baseline/insufficient-evidence, no cross-activation load compare; History/PR retains A; B gets own baseline/then progression; A1 return uses A1 evidence with return guard based on recent overall training context; explanations name program/activation source. **Fallback:** If program switch happens without completing old workout -> existing activation confirmation save/discard gate; if target mismatch in same activation after edit -> new baseline; cross-program PRs still appear in all-time records (not progression). **Baseline:** Current progression is activation/program scoped (`exercisePerformanceHistory` scope ACTIVATION/program) and archives old weeks; matches. `return-to-training` scans app-origin sessions across weeks; state.js activation switch archives. Proposed preserves.

---

## 21. Alternating home and commercial gyms

**Inputs:** Bench Press, two equipment profiles: Home (barbell 20kg, plates [20,10,5,2.5,1.25], dumbbells limit 30) and Commercial (bar 20, plates 25/20/15/10/5/2.5/1.25, cable stack etc.). History:
- Home `2026-12-05`: Bench 4×5 @80 kg all hit, stamped `home`.
- Commercial `2026-12-09`: Bench 4×5 @100 kg all hit, stamped `commercial`.
- Next session `2026-12-12` at Home (session uses Home profile, temporary/persistent switch); target 4×5; policy environment strict.

**Calculation:** Destination environment Home; comparable evidence filters stamped `home` only (ignores commercial 100 kg despite being latest). Latest Home occurrence Dec 5 (7 days ago, normal) all hit 80×5 → Double load-up: next step 2.5 kg → 82.5 kg (Home plates can build 82.5: 20 + 31.25/side = 25? Home plates only 20,10,5,2.5,1.25: per side 31.25 = 20+10+1.25 =31.25 yes 82.5 buildable). Action increase-weight 82.5×5 at Home. Explanation “Last Home bench 5 Dec 80×5 (7 days); Commercial gym work (100 kg) not compared because different profile/machine setup. Add 2.5 kg at Home.” If next session Commercial, its evidence is Dec 9 100×5 → 102.5×5; logger previous-values and recommendation both show commercial history. If machine row not bench: separate per profile stacks; no cross.
**Expected output:** Home next 82.5×5×4; Commercial next 102.5×5×4; profiles maintain independent baselines; history shows stamps/profile labels; no mixed comparison. **Fallback:** If Home setup ladder/plates cannot build 82.5 (only 5 kg plates) → snap to next buildable within 2.5? If no buildable >80 within step → maintain 80 with equipment message / offer configured 5 kg step; if prior rows unstamped legacy, policy `allow-legacy` treats as low-confidence reference not equal to stamped other gym; if athlete forgot to switch profile, completed sets stamp the active profile they used, which may make them incomparable later if wrong—UI environment sheet + confirm before session? Existing temporary switch; add visible active environment on cockpit/prep; user can correct environment? Proposed allow stamp correction only via explicit correction with preview, never auto. **Current baseline:** logger previous-values filters environment but progression did not (A1 probe); proposed fixes.

---

## 22. Hybrid athlete completing hard running sessions

**Inputs:** Athlete runs hard interval session `2026-12-18` (duration/RPE logged → training load/readiness context; e.g., readiness/risk `watch` or `high` from existing owners), also bench target 4×5 @100 kg at session `2026-12-19`; previous clean bench `2026-12-15`: 4×5 @100 hit target, RIR2, finished, same setup/environment; policy Double; recovery-aware progression On. Scenario A: recovery caution `watch` (e.g., hard running + load/readiness signal) at destination Dec 19. Scenario B: recovery caution `high`. Scenario C: hard run but no caution (recovery neutral).

**Calculation:** Evidence bench complete/hit, no hard effort, no stall; policy would load-up to 102.5×5. Guard precedence checks recovery signal before policy outcome: if `watch`/`high` and `respectRecoveryCaution` true, any increase is converted to `maintain`/`repeat-session` at current target 100×5; adjustment `recovery-hold` with signal/platform reference; no auto reduction, no program/TM change, no deload forced (separate recovery advice may suggest deload preview if sustained high). Scenario C no caution → normal load-up 102.5×5. After running easy/rest and readiness normal next session, previous clean normal evidence (including any completed normal session) applies; held recommendation didn't mutate policy, so the next clean session can progress using Dec 15 evidence (if no intervening normal evidence) or latest normal evidence.
**Expected output:** A/B: action `maintain`/`repeat-session`, target 100 kg × 5 × 4, `adjustments[0]={type:'recovery-hold', signal:'watch'|'high', source:'readiness/risk'}`; explanation “Your bench session on 15 Dec reached 4×5 at 100 kg; normally next is 102.5×5. Held at 100×5 because readiness/load signals are elevated after recent hard running. Progression rule and program unchanged; this clears as recovery signals ease.” Never says injured/overtraining/medical; confidence moderate; evidence includes running context and source freshness; if athlete chooses “Use 102.5 kg” → session override recorded, not default. C: load-up 102.5×5 normal.
**Fallback:** If running/health data stale/missing → no recovery signal, proceed normally; if readiness low confidence → risk gating excludes; if athlete turns recovery-aware progression Off → no recovery hold (ordinary warnings still shown); if hard run + repeated missed/effort hard → stall rules may reduce/review; if hybrid load persists high across sessions, recovery evidence supports optional deload preview via existing block/recovery workflow, never automatic. **Baseline:** `recovery-context.js` returns watch/high and engine holds; preview currently omits recoverySignal so Home/Train could show 102.5 while cockpit holds (A6); proposed unified recommendation fixes all surfaces.

---

## 23. Additional policy recipe examples (non-normative but specified as presets/config)

These are original configurable recipes using the primitives, not copied proprietary program text:

| Recipe | Policy configuration | Deterministic outcome |
|---|---|---|
| **5/3/1-style strength wave** | training-max policy; TM per lift; week percentages [65/75/85], [70/80/90], [75/85/95], [40/50/60] or custom; top set fixed/AMRAP targets (e.g., 5/3/1/5 with last set AMRAP per cycle); TM increment (+2.5 kg press/bench, +5 kg squat/deadlift configurable) after successful cycle; no increase on failed AMRAP/TM preview; deload 3×5 at 40/50/60 or configured; set/rep/percent editable. | TM 120 → week1 top 102.5×5 (85% of 120 rounded); if all cycle anchors meet target/failed AMRAP guard, next cycle TM 122.5/125 preview/apply; if missed AMRAP hold TM or repeat week per policy; no silent TM change. |
| **Greyskull-style linear + AMRAP last set** | linear policy fixed 2×5 + 1×5+ AMRAP; upon all sets/reps (incl. AMRAP min 5) → add configurable increment; if fail 2 sessions in a row → reset weight by configurable % (e.g., 10%) after preview; AMRAP overperformance can skip extra jump if explicit config; deload optional. | 100 kg 2×5+ last set 5+; all hit → +2.5 kg next; two consecutive misses at same load → reset to 90 kg preview (not automatic); AMRAP 8 reps with policy `amrapBonus` could add double step only if configured. |
| **Hypertrophy rep-range progression** | Double/Triple with range 8–12/10–15/12–20, goal buffer +1 (hypertrophy), optional add set every N successes up to maxSets, load step 2.5/5 kg, optional RIR target 1–3, effort hold. | 3×8–12 @60: 12,11,10 → next 60×11 all; all 12 → load 62.5×8; triple config at 4×12 → add 5th set at 60×12 before load; at max sets → 62.5×8 and reset sets. |
| **Percentage-based strength block** | training-max/progression policy, week percentages 70/75/80/85/90 of TM, fixed reps 5/5/4/3/2, back-offs % of top/TM; TM update at block test/manual; deload rule; no automatic TM from e1RM. | TM 140 → week3 top 112×4 (80% rounded 112.5 or 112? 140×0.80=112; nearest 2.5 = 112.5? 112/2.5=44.8→45=112.5; plate buildable 112.5: 20+46.25/side=25+20+1.25=46.25 yes); performed 112.5×4 hit; next week 119×3? 140×0.85=119→120 nearest 2.5 (47.5/side 25+20+2.5=47.5) = 120; progressions guided by block schedule; TM change explicit/manual/test. |
| **Time/distance holds** | time/distance policy; 3×45s plank, target 45s, all hit → duration increment `max(5 s, round(target × 0.05 / 5) × 5)` = `max(5, round(0.45)×5)` = 5 s → 50 s; 3×40 m carry → +5% = 2 m → 42.0 m. | all hit → next 50 s / 42.0 m; miss → maintain target; no e1RM/tonnage, hold/carry records; effort optional hold. |

Every recipe must be implemented as policy configuration/preset data and covered by `08` examples + regression tests; no per-program hard-coded engines outside the one evaluator.
