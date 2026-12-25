# 14 — Recommended 0.41.0 release scope

Status: APPROVED with corrections (independent review conditional approval). Phase 1 corrective pass and isolated M1 foundations are authorised; no production integration, schema activation, version bump, release or deployment is authorised yet. Baseline 0.40.0 is healthy (4,592 tests pass); 0.41.0 remains a complete, coherent loop rather than a partial advanced UI.

## A. Recommended 0.41.0 — “Advanced Programming & Progression”

**Promise:** An athlete can precisely program individual sets, choose how each exercise progresses, understand why the next target is what it is, override it deliberately, and retain exact history — while a beginner still creates and logs a normal workout without seeing any of it.

### In scope (ship in 0.41.0)

1. **Canonical set programming and editor**
   - Exercise target sheet default remains sets × reps; the approved progressive-disclosure label is **“Set plan”**.
   - `Set plan` builder: straight sets, warm-up sets (and optional prescribed warm-up ramp), top set, back-off sets (absolute, % of top set/TM), ascending/descending/reverse pyramid via ordered per-set targets, drop sets with percentage/absolute segments, AMRAP target (min/cap), failure flag, timed/isometric and distance sets, tempo, per-set rest, per-set effort target, per-set note, progression eligibility override.
   - Repeated exercise blocks within one workout/day with stable block IDs.
   - Superset/tri-set/giant-set/circuit metadata/group rest (existing generic group refined; not separate automation).
   - Unilateral/independent sides preserved with per-set plan.
   - Individual prescription fields independent per set: load/weight, reps/range/AMRAP, %, RIR/RPE target, rest, tempo, class, progression eligibility, notes.
   - Tempo now materialised/shown/executed; per-set rest actually settable; prescription notes/alternatives surfaced; warm-up templates/imports usable.

2. **One progression policy engine**
   - Single deterministic evaluator replacing TI1/adaptive/legacy split (wrappers preserved); source/precedence labels.
   - Manual, Linear, Rep progression/Rep-first, Double (default), Triple, Autoregulated RIR/RPE, Percentage, Training-max, Top-set + back-off, Volume accumulation, Time, Distance, Bodyweight, Weighted calisthenics, Assisted; configurable step/effort/cadence/guards/deload.
   - Global → program → block/day → exercise → individual set precedence; exercise preference preserved.
   - Training max records (dated, source, history) with manager UI; calculated percentage loads resolved/rounded; missing TM is an honest blocked state.
   - Rounding with requested/applied explanation; owned ladders/plates/machine stacks; owned-rung/step policy configurable to fix A1/A4/A5/A6/A7/A8 and over-restrictive step cases (weighted calisthenics/dumbbell steps).
   - Configurable deload rule (volume ± load ± effort, cadence optional, preview/apply/undo, never silent); planned/applied deload; deload completion outcome.

3. **Transparent recommendations and explanations**
   - One `NextSessionRecommendation` of record producing same target in Train preview, cockpit, Home/Progress insight, receipt, stall list, exercise history.
   - Actions: increase weight, increase reps/duration/distance, add set, maintain, reduce weight, reduce volume, reduce assistance, repeat previous session, deload, resume after break, insufficient evidence/baseline/needs-input.
   - Explanation sheet: result/target, last time actual vs prescribed, rule + source, evidence, equipment rounding, recovery/return/deload adjustments, confidence, override/choice.
   - Manual override this session (persisted/expired) vs make default vs edit prescription; suggestion fills blanks only; never auto-logs/completes.
   - Stall/plateau review; deload recommendation/preview; return/break/reduced training (approved optional user-controlled marker, no medical inference) scenarios; 15-day ease-back and 42-day restart defaults; hybrid hard-running recovery hold; missed workouts; exercise replacement; program changes; alternating gyms; time-limited sessions.

4. **Execution, history and analytics integrity**
   - New session storage canonical ordered blocks/sets/segments keyed by immutable `sessionOccurrenceId`; legacy read adapters; freeze prescription at session start; preserve history against program edits; explicit handling of same-day multiple sessions, moves, backdating, discard/restart, substitutions, restoration and repetition.
   - Cockpit logging ordinary path unchanged (five-column rows/tap speed); advanced rows show roles/segments/targets/pre-set rest/tempo/effort; rest timers obey per-set precedence.
   - History/receipt/recap/edit saved/repeat/delete+Undo/share/CSV/plan/routine JSON/training context handle snapshots/blocks/segments truthfully.
   - Approved contribution matrix single owner: warm-ups zero; ordinary/top/back-off one each; drop/rest-pause/myo/cluster parent structures one set-equivalent each; actual segment volume counted once; no combined separated-rep PR/e1RM; independent eligibility for volume/PR/e1RM/fatigue/muscle/progression; legacy analytics including legacy drop-set accounting unchanged.
   - **Local only:** no backend/database/sync; backup/restore OHB/JSON/encrypted, split storage, Android mirror, v23→v24 additive migration, validation/merge/rollback, old backups readable.

5. **Studio UX and quality**
   - Progressive disclosure; simple path default; all new sheets/screens use tokens/components; responsive 320/390/412/820/1440; Light/Studio/AMOLED; 200% text; keyboard/screen reader/44px/safe area/reduced motion/Back/focus.
   - Prototype/gallery reviewed; real implementation verified by updated browser checks + full gates.

### Explicitly deferred beyond 0.41.0

| Feature | Rationale |
|---|---|
| **Wave loading** and **undulating periodisation** (daily/weekly varying intensity schemes) | Useful for specific strength/powerlifting templates but can be expressed as policy presets later; adds complexity to editor/explanation and not needed for core loop. Configurable engine primitives make later addition straightforward. |
| **Full guided Myo-rep / cluster-set logging UX** | Data model/accounting can support; guided mini-set timers/segments UI is niche and adds execution risk. Ship drop sets/rest-pause/AMRAP/top-backoff in 0.41; offer myo/cluster model+data with simple segment logging only if owner prioritises, otherwise 0.42. |
| **Routine blank editor and full routine structure editing** | Routines remain session templates; saving from session/plan-day covers common use. Dedicated routine editor can follow. |
| **Full circuit/round automation and distinct tri/giant semantics** | Existing generic group rest works; metadata labels + group rest in 0.41; automated round/timer workflows later. |
| **Goal projection ranges/ETA/trend confidence** | Goal targets context only in 0.41; predictive modeling needs more evidence/statistical design and risks false precision. |
| **Block auto-periodisation templates / template marketplace** | Configurable policies + manual/planned blocks are enough for first release; curated recipes later. |
| **Self-hosted sync** | Explicitly separate product/security decision; data model IDs/snapshots/merge prepare for it but no sync code in 0.41. |
| **Advanced volume landmark auto-suggestions for muscle priorities** | Existing muscle load/volume guide retained; no automated volume targets in 0.41 to avoid false precision and scope. |
| **Running expansion** | Parked by product direction; preserve existing running. |

## B. Why this scope

- **Complete user loop:** author precise set plan → execute/log → get transparent next target/explanation → override/understand → history/analytics preserve truth. Without M6 explanation/override the advanced sets are opaque; without M5 execution/snapshot they are unsafe; without M1–M3 the model would be a UI veneer. Ship the loop.
- **Beginner safety:** progressive disclosure keeps ordinary logging unchanged and avoids burdening users with progression terminology.
- **Regression control:** stages M1–M8 with golden parity, single set-accounting, one evaluator, adapters and staged flags reduce the risk of a big-bang rewrite.
- **Competitive differentiation:** transparent deterministic rules + local-first hybrid context + advanced set support with honest accounting is distinctive against opaque AI/generated or paywalled/cloud products.
- **Risk-balanced deferrals:** wave/undulating/myo/cluster advanced UX/routine editor/goal projections/sync are valuable but not required for the core promise and carry disproportionate complexity/risk.

## C. Release packaging and gates (when implementation approved)

- Version bump only in implementation PR after approval; 0.41.0/versionCode next unused strictly greater than 1660 per `docs/versioning.md` (e.g. 1661) decided by owner; schema v24 migration additive; no version bump in Phase 1 docs/prototype PR.
- Shipped changes require `npm run build-id:gen`, `npm run precache:gen`, `npm run verify`, `npm run preflight`, Android Gradle test/lint/assemble/instrumentation as applicable, privacy checks, exact-head CI, owner approval. Manual deployment/release/tag only by maintainer later; Phase 1 stops at draft PR.
- Rollback/rollout: prior Worker/APK preserved; v24 additive data; no automatic data downgrade; backup before migration validated; recovery gates.
- Release notes/README/CHANGELOG/roadmap/handoff/docs-owning counts updated only when implementation lands.

## D. Success metrics (product outcomes, not vanity telemetry)

No telemetry/analytics tracking. Evaluate through local tests, user/owner review, and opt-in feedback:
- Beginner/simple flow completes with no extra taps or screens vs 0.40 (browser tap/keystroke measurements).
- An advanced plan with top set/back-offs/drop/AMRAP/per-set rest can be created, executed, corrected and reviewed end-to-end offline without data loss; accounting fixtures match expectations exactly.
- Every recommendation surface shows identical target/action and explanation for the same state/date; every scenario S01–S23 has deterministic expected output.
- No regression in history/PR/estimated-1RM accuracy; old backups restore; large-history performance within budget.
- Accessibility geometry checks pass at all required viewports/themes/text scales; no overflow/overlap; 44px targets measured.
- Qualitative owner/athlete review confirms beginner simplicity and advanced usefulness; independent reviewer signs off exact commit.

## E. Conditions to proceed beyond M1

1. Independent reviewer accepts the corrected contracts, prototype evidence and M1 pure foundation PRs (`17` records the final owner decision register).
2. Owner explicitly authorises M2+ and any production schema/storage/UI integration; M1 remains dormant with no v24 persistence enabled.
3. Subsequent implementation plan/resources/gates agreed before each milestone; release/merge/deploy/tag only on explicit owner approval of the exact green commit.
