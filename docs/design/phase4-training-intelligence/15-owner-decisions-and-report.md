# 15 — Owner-facing report and decisions

## Report

### 1. What OpenHybrid already does exceptionally well

- **One owner per calculation in most mature areas**, with pure deterministic
  models and explicit evidence boundaries documented in source headers.
- **Honest evidence gates**: new athletes build a baseline before load
  interpretation; stale/missing health data is excluded; first-ever lifts are
  not PRs; high-rep/bodyweight/banded sets are not forced into e1RM; missing
  RIR/RPE is unknown, not zero.
- **Local-first, private, offline** — no account, backend, telemetry, cloud or
  external AI. State is one validated local source with additive slices and an
  Android private mirror.
- **Adaptive progression is genuinely strong**: strict independent validation,
  equipment ladders/increments, assisted/bodyweight/banded/timed/distance
  handling, setup comparability, repeated-miss plateau detection, return
  staging and recovery holds.
- **Phase 3 scheduling/flexibility** is a real foundation: preview/apply/Undo
  for moves, skips, fixed run anchors, multiple gyms, substitutions, time
  adaptation, retained changes, quick-builder and return after break, with
  history immutability.
- **Resulting UX is calm and visually consistent** with Studio tokens; no
  redesign is needed, only wiring and cleanup.

### 2. What is currently broken or inconsistent

Confirmed against 0.38.0 with deterministic fixtures (see
[`05-confirmed-defect-register.md`](05-confirmed-defect-register.md)):

1. **A1 (high):** insufficient load baseline + 2 recent RPEs bypasses the
   building-baseline guard → "Load is low — ramp it up", badge **Detraining**,
   "fitness is starting to slip" for a new athlete.
2. **B1/B2 (high):** programmed deload + high readiness → morning mission and
   ask-the-coach both say "pushing" while the briefing's own coach line says
   keep it light. Readiness score text also says "primed for high-intensity/PR".
3. **C1 (high):** `dayVerdict()` has **zero production consumers**; every
   surface re-decides precedence independently.
4. **E1/E2 (high):** a moved-away workout still drives recommendation,
   briefing mission and rest-card guidance; a skipped workout still renders as
   today's `ready` workout.
5. **E6 (high):** retained per-week overrides (`weekOverrides`) are ignored by
   Home recommendation, briefing, Today card and weekly-review adherence; a
   week overridden to Rest still shows "ready · Upper Strength".
6. **E4 (medium):** equipment/environment stamps are applied by the logger's
   previous-values lookup but not by progression/recap/insight; a Gym B bench
   session becomes a Gym A load suggestion (102.5 kg) while Gym A history is
   empty.
7. **D-10 (medium):** deload recognition is split across at least five
   different predicates; an applied deload (`deloadApplied`) or a
   `deload:true` week with a non-leading label is a deload to the phase owner
   but progression still returns the next progression slot.
8. **D-05 (medium):** Garmin sleep reaches readiness but not risk sleep-debt or
   coach evidence (those read only `healthConnect.sleep`).
9. **D-06 (medium gap):** ACWR spike + TSB debt from the same sRPE series reach
   high "Overtraining risk" without any non-load corroboration; readiness load
   overlaps too. Copy over-claims injury/medical certainty.

### 3. What exists but is insufficiently connected

- `dayVerdict` (shared disposition) is built and tested but wired to nothing.
- Readiness/recovery evidence, risk, Hybrid Score and phase/deload owners all
  exist, but don't share one effective-day context.
- Phase 3 move/skip/rotation/override/environment/time-adaptation/return
  metadata exists, but Home and coaching still read base programme arrays and
  bypass it.
- Hybrid balance/load analytics describe strength vs endurance, but nothing
  turns that into optional scheduling/interference awareness; no event dates.
- Goals exist only as lift-target numbers (`prGoals`), body target/rate and
  running threshold; no unified goals or goal progress in weekly coaching.
- Muscle exposure/volume guides exist for quick-builder/Progress but are not
  used for optional scheduling hints.
- Health source merging exists (`health-sources.js`) but three legacy readers
  bypass it.
- Environment stamping/filtering exists but only one consumer uses it.

### 4. What genuinely needs building

Only three genuinely new capabilities are justified:

1. **A unified effective-day + day-disposition model** (extend `day-verdict`
   into the single decision object consumed by all surfaces). Mostly wiring,
   pure functions, no schema change.
2. **A shared progression comparability context** (environment + setup +
   prescription + adaptation + deload/return context) used by both existing
   evaluators, logger, recap and insights. Mostly passing/using data that
   already exists.
3. **Optional hybrid interference/event intelligence** (4E) and a **unified
   local goal model** (4F): event dates, modality-aware optional
   move/shorten previews using existing Phase 3 actions, goal progress without
   false precision.

Not built: backend/account/cloud, LLM/chat coach, new permissions, new
navigation, extra dashboards/gauges, mandatory questionnaires, injury/medical
prediction, or a replacement progression engine.

### 5. What should be simplified or removed

- Remove the unguarded "push" voice from briefing mission, coach-qa and
  readiness score text; only the disposition recommends today's action.
  Any future recommendation dismissal is presentation-only, applied after the
  recommendation is computed.
- Treat unknown load as **unknown**, never 0 (A1); baseline gate everywhere.
- Consolidate deload predicates into `programs/phase.js`; remove label regexes
  in engine/insight/stall/hybrid config; wire or delete dead `plannedDeload`.
- Consolidate sleep/health readers through `health-sources.js`.
- Cap signal groups so one load series cannot produce a high-severity medical-
  sounding warning; soften "Overtraining risk"/injury language to descriptive
  fatigue/load guidance.
- Stop carrying unused always-loaded Phase 3 modules on startup; lazy-load
  sheets to recover the measured Phase 3 startup increase.
- Keep finish retention optional and collapsed; no extra mandatory steps.

### 6. Recommended implementation sequence

1. **4B — Daily coaching consistency (P0):** fix A1; build `EffectiveDay` +
   `DayDisposition`; wire recommendation, briefing, card, notifications,
   coach-qa, cockpit and weekly review; fix moved/skipped/week-override;
   deload hold in disposition/progression; remove push contradictions.
2. **4C — Personalised progression (P0/P1):** environment comparability
   across all readers; single deload truth in both evaluators; adapted/return
   rationale; confidence/why; threshold parity.
3. **4D — Recovery & intelligent deloading (P1):** merged health source
   everywhere; penalty caps; copy tone; HRV/sleep baseline robustness;
   optional recovery previews preserving exclusions.
4. **4E — Hybrid interference (P1/P2):** optional event dates, modality-aware
   conflict hints, preview-only move/shorten using Phase 3; no automatic plans.
5. **4F — Goals & weekly reviews (P2):** additive goal model, honest goal
   progress, one weekly focus from same evidence.
6. **4G — UX, performance & release (P1 perf / P2 release):** implement
   proposed Home/Workout/Finish/Progress using existing Studio components,
   lazy-load Phase 3 sheets, full verification and owner-approved release.

4A is this documentation-only milestone; no 4B code is started.

### 7. Highest-value improvements

1. **Fix A1** — tiny change, removes damaging new-athlete detraining advice.
2. **Wire the day verdict / effective-day resolver** — fixes B1/B2/C1/E1/E2/E6
   in one coherent model and prevents future contradictions.
3. **Consolidate deload truth** — fixes E5/E5b and gives one reliable context
   for readiness/return/progression.
4. **Apply environment comparability everywhere** — fixes E4 and protects the
   core strength promise ("never transfer loads across gyms").
5. **Read one merged health source + cap load-only risk** — fixes D-05/D-06
   and makes fatigue guidance trustworthy and non-alarmist.
6. **Measure lazy loading against the Phase 3 startup regression before
   claiming a fix** — import growth is plausible, not proof; use the controlled
   A/B plan rather than speculative loading changes in 4B.
7. **Ship the proposed UI only after the logic is coherent** — calm, fewer
   contradictions, no new dashboards.

### 8. Decisions requiring owner input

| # | Decision | Recommended option | Why / impact |
|---|---|---|---|
| 1 | Confirm **4B as next implementation milestone** and permission to refactor/extend `day-verdict`/recommendation/briefing/coach-qa contracts | Approve 4B as specified, docs-only 4A remains first | Removes the highest-severity contradictions first; no schema change expected |
| 2 | **Readiness semantics**: keep readiness as physiology-only score, move all "what to do" action copy into disposition/verdict | Approve physiology-only readiness; remove "push/PR" text from `readinessRecommendation` | Prevents high readiness from ever overriding deload/rest/return; cleaner ownership |
| 3 | **Risk escalation & language**: load-only signals capped at watch/caution; high requires independent non-load signal; replace "Overtraining risk"/injury-risk wording with descriptive fatigue copy | Approve cap + descriptive labels (keep "not a diagnosis") | Aligns with ACWR critiques; avoids medical overclaim; changes risk tests that encode old behaviour |
| 4 | **Deload semantics**: single phase resolver (`resolveProgramPhase`) is authoritative including `deload:true` flag and `deloadApplied`; progression always holds; conditional "Deload if…" never triggers | Approve | Fixes E5/E5b; keeps deload evidence conservative |
| 5 | **Daily recommendation dismissal/override** scope: presentation-only filter applied **after** computing the underlying recommendation; keyed by date+signature; never changes progression, programme/schedule state, recommendation calculations or workout availability; safety card remains; new/worse signal resurfaces. Not added in 4B corrective milestone (design approved for later). | Approve as specified; implement later when needed | Satisfies dismissible presentation without hiding safety or mutating data; keeps 4B corrective scope tight |
| 6 | **4E hybrid interference scope**: optional local event dates; which imported modalities count; hints preview-only, low-confidence, disableable; max one hint/day | Approve optional/local/dismissible; start with strength-vs-running/cycling/imported endurance + event taper; cycling/swim first-class later if evidence/UX agrees | Differentiation without becoming a second coach or making unproven injury claims |
| 7 | **Goals model (4F)**: additive local goals (strength/rep/running/consistency/event/hybrid); keep existing `prGoals`/targetWeight/threshold data; no cloud/social | Approve additive local model; keep `prGoals` compatibility | Needed for long-term coaching; schema additive only with validation/backup tests |
| 8 | **Performance priority**: do not introduce speculative lazy loading in 4B; measure controlled A/B in 4G before claiming startup recovery | Approve as specified | Import growth is a plausible contributor, not proven causation; avoids unverified optimisation |
| 9 | **Release approach**: 4A docs PR first; next production release only after owner-approved exact-head verification and protected process | Approve docs-only draft PR; separate explicit approval before any 4B merge/release | Keeps release discipline and audit trail |
| 10 | **Evidence/UX thresholds**: approve that fixed thresholds (ACWR bands, HRV ratio, sleep hours, readiness weights, return 15/41 days) remain labelled conservative heuristics and are not presented as scientific facts | Approve documentation/copy rule | Prevents future copy from re-introducing false certainty |
