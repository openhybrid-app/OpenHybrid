# 09 — Studio 3.0 user experience specification

**Status:** NORMATIVE Studio 3.0 UX contract after review. The corrected interactive prototype is isolated in [`prototypes/index.html`](prototypes/index.html); gallery in [`gallery/index.html`](gallery/index.html). These are design artefacts, not shipped screens. All names/data are synthetic. Approved product decisions: beginner `sets × reps` stays unchanged; progressive disclosure uses the label **“Set plan”**; 15-day ease-back / 42-day restart thresholds are transparent defaults; optional user-controlled reduced-training marker with no medical inference; Studio 3.0 visual language; local-first operation.

## A. Principles

1. **Simple by default.** A beginner creating a plan or logging a workout sees “sets × reps” and the same five-column set row as 0.40. No progression terminology is required to train.
2. **Progressive disclosure, one step at a time.** Advanced set structures, percentages/TM, policy configuration, explanations and overrides live behind explicit labelled actions/sheets (“Set plan”, “Why this target”, “Progression rules”, “Advanced”) — never inline clutter or nested modal mazes.
3. **Answer first, evidence one tap away.** The next target is one line; tapping opens one explanation sheet with previous performance, why, rule/source, rounding and adjustments. No separate dashboard needed for daily decisions.
4. **Studio 3.0 language.** Warm paper/charcoal, semantic tokens, typographic hierarchy, flat divider-separated sections, one teal primary action, quiet secondary actions, existing `.btn-action-block`, `.s-row`/settings builders, native `<details>` disclosures, managed bottom sheets; no new palette/framework/gradients/card stacks.
5. **Honest states.** Distinguish planned/logged/finished, estimated vs measured, no-data vs zero vs failed, reported vs inferred, adapted vs normal. Never fabricate a target, PR, deload or history.
6. **Athlete control.** Suggestions fill blanks only; never auto-complete, never silently change plan/program/TM/history; every apply has preview/cancel/Undo where practical; overrides are explicit and expirable.

## B. Information architecture and entry points

No new bottom destinations. Existing four destinations stay: Home, Train, Progress, Plans. History remains exact record; Settings remains Home gear.

| Need | Entry (existing or declared destination intent) | Surface |
|---|---|---|
| Create/edit program | Plans → plan → Edit plan (existing) | Program editor (Schedule / Progression / Analysis) extended with set-plan access |
| Edit exercise prescription | Plan editor → day → exercise row → target sheet (existing `b-lift-target`) | Exercise target sheet, with “Set plan” progressive disclosure |
| Edit progression rules | Plan editor → Progression tab / exercise options “Progression” / Settings → Training → Progression | Existing sheets/leaf; new “Progression rule” sheet + settings rows |
| Manage training max | Exercise target sheet percentage field / exercise options / Progression sheet / Settings → Training → Progression | “Training max” manager sheet + push route or existing exercise sheet; show history/effective date |
| Preview weeks | Plan editor → Progression → Simple/Advanced preview (existing) | Weekly progression preview list + confirm apply/Undo |
| Exercise progression history | Exercise target sheet “Progress” / Exercise detail / Progress → Main exercises → exercise | Pushed `#trainExerciseScreen` existing route or dedicated existing exercise detail; timeline model + snapshot display; if new screen/overlay, declare in destinations |
| Next-session recommendation | Train landing session preview; active cockpit exercise card; Home Today/insight; finish recap | One-line target + “Why” button → explanation sheet |
| Explain target | Any “Why” / target label / rationale line | `Next target` bottom sheet (existing managed modal family) |
| Manual override | Explanation sheet / cockpit target row “Adjust” / set row options | Override sheet: this session / make default for exercise / edit prescription |
| Stall/plateau review | Explanation sheet if stalled; Progress → Main exercises/Stalls; exercise progression history | Existing stall list/detail extended with rule-aware review + actions |
| Deload recommendation/preview | Explanation sheet/deload banner; Progress Reviews → Block Review; program editor week deload | Existing lighter-week sheet / new deload rule preview sheet; apply/undo |
| Post-workout summary | Finish review → after save receipt / session recap | Recap “Next time” section + per-exercise rows; optional “Review progression” expands without blocking Done |
| Workout execution | Train → Start/Resume → active cockpit | Extended set rows/blocks with role tags/planned vs actual; ordinary rows unchanged |

Any new named destination/intent must be added to `js/navigation/destinations.js` and covered by registry/origin tiles; keep count changes synchronized with docs/tests if inventory is ratcheted. Prefer reusing existing modal roots/sheets to limit new destinations: target sheet, set sheet, exercise options sheet, progress sheet, explanation sheet (new) etc.

## C. Screen specifications

### C.1 Program editor — Schedule / Progression / Analysis (extended)

**Entry:** Plans → plan → Edit plan. Existing Plan → Week → Day navigation and header preserved.

- **Schedule tab:** unchanged day rows and day editor. Exercise row shows name + target summary (`4×5 · Top set plan` when advanced). Row `•••` menu adds **Edit set plan** (opens exercise target sheet) and **Progression** (opens block/exercise policy sheet). No advanced controls inline.
- **Progression tab:**
  - Existing Simple (Steady/Build volume/Build intensity + deload cadence) and Advanced weekly grid remain as “Weekly targets”; add a **Progression rules** summary card below/above in quiet `.s-group`:
    - `Program default: Double progression · Strength · 2.5 kg` [Change].
    - `Per-exercise overrides: 2` (row opens list of overridden exercises).
    - `Training maxes: 7 lifts · 3 need review` (opens TM manager if any percentage prescription references TM).
    - `Deload: half sets (legacy default)` [Edit rule] or planned deload weeks listed.
  - Advanced weekly grid unchanged (sets/reps/phase/deload + copy/forward) — do not overpromise “Advanced programming”; label section “Weekly targets”.
  - **Weekly progression preview:** before applying bulk edits/deload/rule changes, existing preview rows show week, before → after target summary (`4×5 → 4×5 @ 105 → 107.5?` in preview only), phase, deload badge; completed weeks labelled `Completed · kept`; confirm/cancel + Undo. For new rules, preview includes computed target sample per week (e.g., W1 102.5×5, W2 105×5) and any unresolved TM warning; never writes without confirm.
- **Analysis tab:** existing preview/plan analysis; add concise “Targets & progression” check: any percentage target missing TM, any policy unsupported by set shape, any equipment missing required ladder/setup. Tapping issue opens the exact field/sheet.

**States:** empty/day rest; draft validation; save failure banner/retry (existing); legacy program upgraded draft shows `Converted from earlier plan format` notice only after owner approval/migration; undo bar.

### C.2 Exercise target sheet (existing sheet extended)

**Open:** tap exercise target summary in Plan editor day. Existing bottom sheet, bounded scroll body, fixed header/footer. At 390/412/320 stacks fields in one column; at wider/tablet max-width contained.

Top to bottom:

1. **Header:** exercise name + close; scope control existing (`Applies to: Plan / Week N`), effective target summary line.
2. **Simple section (default, always visible):**
   - `Sets` stepper/number (1–20), `Reps` text/structured (`5`, `8–12`, `5+` AMRAP), `Rest` (sec, optional), `Starting load` (display unit, optional), `Target effort` (RIR min–max optional), `Rest / load / effort` summarized `None`/values.
   - `Set plan` quiet row/button: `Set plan: Straight sets · 4 sets` → opens set-plan builder sheet. If legacy/simple target homogeneous, shows current expanded summary.
3. **Optional fields behind disclosure (`More prescription options`):**
   - Set shape: Reps / Time / Distance (segmented; existing); Time (sec) or Distance (m) field appears per shape.
   - Load mode: Weighted / Bodyweight / Assisted / Band (only supported modes for exercise metadata? Keep existing warning/unknown handling; presented clearly).
   - Weight meaning: Each / Both / Per side (dumbbells only, existing).
   - Band / Assist (kg) according to load mode.
   - Tempo (`3-1-2` with hint “eccentric-pause-concentric; seconds”; invalid explains inline; not used to auto-progress).
   - Alternatives (`comma-separated`, up to 6; shown in logger/swap candidates).
   - Exercise note (240 char) — carried into cockpit/row note (existing prefs note unified? Avoid duplicate: prescription note for this plan target; exercise preference note separate but one displayed; specify priority).
   - For percentage target: `% of training max` field + `Training max: 120 kg (effective 1 Dec)` row [Manage]. If TM missing: warning inline `Set a training max to calculate loads` with action. Saving keeps the target unresolved (`needs-training-max`): it is shown honestly and cannot start a prescribed load until a dated TM exists; no `0 kg` fallback.
4. **Progression section (collapsed row):**
   - `Progression: Inherit · Double progression` [Configure] — opens policy sheet scoped to this exercise/block.
   - `Deload rule: Inherit` (if block override needed).
5. **Advanced set plan builder (sheet)** — see C.3.
6. **Progression history row:** `View progression history` [History] — opens timeline for exercise (existing exercise detail route or pushed sheet).
7. **Footer:** `Save target` primary; `Use week default` secondary quiet (existing); cancel/close returns focus.

**Copy examples:** `Sets and reps are the default. Add a set plan only if you want different work on individual sets.` `Tempo is a coaching cue; progression rules ignore it.`

**States:** invalid numeric fields inline; unsupported shape/load combo shows inline guidance; week override existing; deload note; save failure stays open with error.

### C.3 Advanced set builder (sheet)

**Entry:** Exercise target sheet → `Set plan`.

**Copy — set structure vs progression method (required):** `Set structure is what you perform (e.g. Top set + 3 back-offs). Progression method is how the next target is chosen (e.g. Double progression). They are independent: back-offs stay support and any % of top-set back-off recalculates from the next top-set target after rounding.` The sheet labels the structure separate from `Progression: Inherit program · Double progression`; the `Top set + back-offs` choice is a template for the structure, while `Double progression` is the inherited method. The rule sheet's optional `top-set-backoff` preset is labelled as a convenience preset that anchors on the top set, not the only way to use the structure.

A compact ordered list of divider-separated set rows in the sheet body (no card stack):

- Header: `Set plan` + `Straight sets` preset / `Top set + back-offs` / `Pyramid` / `Drop set` / `Rest-pause` / `Myo-reps` / `Cluster` / `AMRAP` / `Timed hold` quick templates (horizontal chips or select; chooses starting structure; athlete can edit). `Use straight sets` resets to simple target.
- Each **set row** shows: drag handle or up/down arrows (44px accessible reorder), role selector/segmented (`Working`, `Warm-up`, `Top`, `Back-off`, `AMRAP`, `Drop`, `Rest-pause`, `Myo-rep`, `Cluster`, `Timed`), target summary (`4 × 5`, `5 reps @ 85% top`, `45 s`, `40 m`), load summary, rest, effort, tempo, eligibility badge/overflow `•••`. Tapping row expands inline or opens **Set detail sheet** (avoid nested modal: inline expandable card within sheet).
- **Add set** primary quiet row with `+ Add set` and `+ Add structure` (drop/rest-pause etc.) below. Remove row with explicit trash and Undo toast/snackbar.
- **Set detail fields (inline expanded):**
  - Role/class select (grouped labels with short explanation: Top set = progression anchor; Back-off = support; Drop/rest-pause/myo/cluster = technique structure, one set-equivalent).
  - Target shape (Reps/Range/AMRAP/Time/Distance); reps min/max or AMRAP min/cap; duration/distance.
  - Load: `Same as previous / Absolute kg / % of training max / % of top set / + / − / Bodyweight / Assisted / Band`; display computed example inline (`85% of 105 kg → 89.25 kg → 90 kg after plates` when top known; otherwise `Calculated at workout`). For percentage field show reference set selector `Top set` or `TM 120 kg`.
  - Per-set Rest (default/0/30/60/90/120/180/custom; hint `Overrides exercise default for this set`); per-set Effort target (optional RIR range; RPE shown equivalently); Tempo optional; Note optional.
  - `Progression eligibility`: default auto per class (`Anchor`, `Support only`, `Not used`), with plain copy; advanced override switch only visible under `More` to avoid overload.
  - Remove/duplicate/insert below (44px text/icon buttons; duplicate clears nothing because template).
- For structured classes (`Drop`, `Rest-pause`, `Myo-rep`, `Cluster`), show **segments sub-list**: e.g., Drop: `Drop 1: −20% (80% of parent) · reps`, `+ Add drop`; Rest-pause: `Mini-set 1: 4 reps · 15 s rest`; Myo-rep: `Activation 8 reps · rest 15 s · mini-sets AMRAP`; Cluster: `3 × 3 reps · 15 s intra-rest`. One summary line: `Counts as 1 working set; volume logs each segment once; not a PR/e1RM or progression anchor unless changed.` Keep this copy visible near structure to set expectations.
- **Footer:** `Save set plan` (commits draft to target sheet; not persisted until target Save? For low-friction, changes apply to target draft, target Save commits to program; Cancel discards). Undo within sheet for structural edits. Show validation summary `1 issue` linking to row.
- **Guard rails:** limit sets/blocks; duplicate exercise allowed only as a new block (existing same-day duplicate rule changes to allow distinct blocks safely; same block exercise duplication within one block not possible). If adding a repeated exercise block from day editor, create new block with distinct blockId, label `Bench Press (2nd block)` but preserve display name; History/recap show block order `Bench Press · Block 2` only when repeated. Editing day uses a block list rather than unique names.

**Accessibility:** rows are groups with labelled headings, buttons 44px, disclosures `aria-expanded`/`aria-controls`, reorder has accessible Move up/down buttons not drag-only, remove confirms/Undo, focus returns after add/remove, no horizontal scroll at 320/200%, sheet body scrolls inside managed modal, keyboard Enter/Escape handled.

### C.4 Progression method selector and rule configuration

**Policy sheet** (opened from program Progression tab / block / exercise / Settings):

Header `Progression for {scope}` + source line `Inheriting from: Program default (Double)`. Sections:

1. **Method** — radio list/cards (flat divider rows, no card stack) with name, one-line blurb, small example:
   - `Manual — no automatic changes`
   - `Linear — add load when every set hits target`
   - `Rep progression — add reps before load`
   - `Double progression (default) — build reps in a range, then add load`
   - `Triple progression — reps, then sets, then load`
   - `Autoregulated (RIR/RPE) — recorded effort can hold or advance`
   - `Percentage / training max — loads from a dated training max`
   - `Top set + back-offs — progress the top set; back-offs follow %`
   - `Volume accumulation — add sets over time`
   - `Time / distance / bodyweight / assisted` options appear as method when shape/mode justifies; otherwise grouped under `More methods` disclosure. Keep list scannable at 390; scrolling sheet okay; at 200% text wraps without clipping.
2. **Rule controls (only fields relevant to selected method, progressive disclosure):**
   - Effort target optional (RIR min/max or RPE equivalents; numeric fields with unit; hint optional).
   - Rep rule (fixed/range, extra reps, cap) depending method.
   - Load step (inherits setup/equipment/global; show resolved value and source) + optional override.
   - Cadence (`Every session / Every week / Every N successes / At block test`).
   - Guards: `Require finished complete session` default on; `Respect recovery caution` inherits global; `After substitution` baseline (default); `On adapted/reduced session` do not progress (default); `At equipment cap` hold (default).
   - Volume ceiling if triple/volume.
   - Deload rule row -> opens deload configuration (if program level) or says inherited.
3. **Preview example** (live update): `If you complete 4×5 at 105 kg → next target 107.5 kg × 5 (plate rounding)`; `If you get 4 reps on one set → 105 kg × 5`; uses synthetic current exercise/target or generic. Uses current policy; no data writes.
4. **Scope and inheritance:** `This applies to: {scope}` plus `Inherit from program` reset. Changing program/block/exercise shows explicit scope banner (existing editor scope pattern); individual set override is done in set detail only.
5. **Deload rule sheet:** choose volume reduction (Halve / Percent / None), load reduction (Percent / None), effort cap optional, duration weeks, cadence (optional auto-plan preview), always `Apply only after preview`; shows `Planned deload never auto-applies; it reduces what is shown and preserves history.` At program level can enable cadence to write planned deload weeks via existing Simple shape preview.

**Settings → Training → Progression (existing leaf extended):** global defaults: progression policy method, progression step, resistance focus, recovery-aware toggle; add `Training maxes` row (list/count) and `Deload defaults` row; keep direct numeric entry controls, inline validation, reset/Undo, search indexing/keys. No new category; page remains same leaf. Exercise options sheet adds `Progression` row (inherits global/program; per-exercise style/policy, preferred effort range, setups, increment/ladder); link to exercise progression history.

**Training max manager:** list rows by exercise/setup/environment with current value, effective date, source (`Manual`, `Tested`, `Program increment`), history disclosure; `Add training max` flow: choose exercise (picker), setup/environment (defaults active), value with unit, effective date, source note; save creates immutable record; edit creates new record superseding, never rewrites history. Show which percentage prescriptions currently depend on it (`Used by: Bench Press 87.5% × 5, Back Squat 80%`); confirmation warning if changing a TM used in active week? Changing TM creates new record effective date; existing session snapshots unaffected; future sessions use new record. Validation: positive, bounded; missing TM state in prescription surfaces link to add.

### C.5 Weekly progression preview

Existing preview sheet extended:

- Header `Preview progression changes` / `Week 2 of 12`; summary sentence from `describeProgressionPlan` (e.g. `3 → 4 sets · 5 reps across 12 training weeks · 3 deload weeks (4, 8, 12)`).
- Rows grouped by week: `Week N · Phase`, before → after target summary; if policy/week percentage/TM preview: sample main lift resolved load (`Bench Press 4×5 @ 87.5% TM 120 → 105 kg`), plus `completed kept` badge for completed weeks; unresolved warnings inline.
- Confirm primary `Apply to N weeks`; secondary `Keep current`; undo toast/bar after apply (existing pattern); no history rewrite. Completed weeks never editable via bulk action.
- Empty/no change state disabled primary with explanation.

### C.6 Exercise-level progression history

**Entry:** target sheet `View progression history`; existing exercise detail/Progress drilldown can also link; prefer existing `#trainExerciseScreen` route and add a `Progression` segment/disclosure if that avoids a new destination. If a dedicated pushed route is needed, declare it and parent back to exercise detail/target sheet.

Content top to bottom (mobile-first, Studio flat sections):

1. Header: exercise name, `Progression history`, environment/setup selector (active profile/setup, archived setups labelled), range/filter (`All / Clean / Held / Adapted` optional quiet filter). No charts required; factual list + optional compact sparkline if existing chart owner reused.
2. **Current rule summary:** `Double progression · Program default` [Change] and current TM if used.
3. **Timeline rows newest first:**
   - Date + session title/Activity link + badges (`Finished`, `Adapted`, `Reduced`, `Deload`, `Substituted`, `Different gym`).
   - Prescribed vs performed summary per block: `Prescribed 4×5 · Performed 105×5,5,4,4` (or per-set list when structured); effort/failure icon/text; environment/setup label.
   - Outcome tag: `Next target 105×5` / `Held — recovery` / `No change — incomplete` / `Baseline` / `Not compared — different setup` / `Rule updated`; concise reason (`weakest set 4`, `all sets hit`, `RPE 9 hold`, etc.).
   - Row `Why` or tap opens explanation sheet for that date (historical evidence frozen; later sessions don't alter old explanation).
4. Empty state: `No comparable sessions yet. Complete a finished set to start your progression history.` Link to start/view exercise.
5. Accessibility: list semantic, timeline dates readable, no color-only tags; 44px row targets; selectors native/44px; focus preserved after filtering.

### C.7 Next-session recommendation in Train preview and active workout

**Train landing/session preview (existing shell):** each exercise row shows:
- name, plan target `4×5`, previous `Last 105×5,5,4,4 · 18 Dec` (setup/environment-aware).
- next target line: `Next: 105 kg × 5 (keep load)` or `Held: recovery` / `Baseline — set your start` / `Needs training max` / `Not compared — different gym`.
- quiet `Why` button (44px) opens explanation sheet. No multi-line rationale clutter; focus note appears only when hold/needs-input, with Why accessible.
- Preview model uses unified `NextSessionRecommendation` with same setup/environment/date/recovery context as cockpit; can never show a conflicting number.

**Active cockpit exercise card (existing):**
- Keep sticky compact band, numeric rail, set table. Add a quiet **suggested target row** above set rows: `Next target: 105 kg × 5 · Double progression` + `Why` button and `Use` (fills eligible blank rows; existing behavior; never ticks complete). If held/no suggestion, show one neutral line (`Keep plan — recovery signals elevated` [Why]) or baseline placeholder; no invented weight.
- Set rows: planned target vs performed remain separate (placeholder/adherence). Role tags for top/back-off/drop/etc. only on advanced plan blocks; ordinary straight sets show existing S1,S2 labels (no new visual noise). Structured set rows show `Top`, `Back-off 1`, `Drop 1`, etc. in existing `set-num-lbl`/badge area; drop segments nested under parent? For logging speed, a drop chain expands to segment inputs only when row is a parent structure; simple athletes never see it. Keep 44px controls; 5-column grid unchanged for ordinary rows; advanced row detail lines (like existing backoff hint) below without adding columns.
- Per-set display: if prescribed per-set rest, row's rest label uses it; if prescribed tempo/prescribed effort, visible in row detail/aria and set sheet, not extra columns.
- If recommendation references a TM or percentage, target shows computed display weight + `% of TM` small note; tap Why shows math.
- Baseline/needs-input states: `Set training max` / `Choose starting load` action inline, not a fake target.

### C.8 Explanation sheet (“Why this target”)

Managed bottom sheet, standard header `Next target` + close/Back; scrollable body; fixed footer with choices. Top to bottom:

1. **Result hero (typographic, not card stack):** action + primary target per block/set, e.g. `105 kg × 5` and label `Keep load · build reps` / `Increase to 107.5 kg × 5` / `Hold at 100 kg × 5` / `Review volume` / `Deload preview`; if overridden, show `Using your override …` beside `Suggestion was …` and keep all warnings visible. Show confidence chip/text (`Based on complete recent sessions`, `Low confidence — effort not rated`) never ambiguous color only.
2. **“Last time” section:** date/session link, prescribed vs performed rows (warm-ups shown only as an excluded count, never in volume/anchors), effort/failure labels, completion state; for structured sets show actual segments; if no prior comparable: honest line.
3. **“Why” section:** rule name + source (`Double progression · program default` or `Exercise override`), one/two bullets from structured evidence: e.g., `All 4 sets reached 105 kg × 5.`, `Effort was RIR 1–2 on every set (easier/within target).`, `Recovery signals are elevated after hard running`, `Last session was adapted (time-limited) so it was not used.` Link `View progression history`.
4. **“Equipment” section:** requested target → applied target and rounding rule; e.g., `Requested 89.25 kg (85% of 105 kg top set) → 90 kg after 2.5 kg plates`, or `Owned dumbbell ladder stops at 30 kg — no increase`; environment label; if different gym, `Different gym profile: baseline`. If unresolved TM: action `Set training max`.
5. **Adjustments list:** recovery hold, return/ease-back, deload, override, adapted session — each with plain reason and “what would clear it” where relevant. Recovery adjustments explicitly state `Your progression rule and program are unchanged; this is advice.`
6. **Your choice / overrides:** if override active show `Using your override: 102.5 kg × 5 — This session only [Clear]`; controls:
   - `Use suggested target` (primary only when actionable and blanks exist; fills blanks, no completion),
   - `Adjust for this session` (opens override sheet),
   - `Edit progression rule` (opens policy sheet with scope awareness; changes future policy not history),
   - `Close` secondary.
   - For hold/baseline/needs-input primary action is contextual (`Set training max`, `Choose starting load`, `Adjust for this session`), never a fake apply.
7. **Footnote:** `Suggestions never change your history or tick sets automatically.` (brief, not noisy).

**Manual override sheet:** target fields load/reps/sets (shape-aware), scope radio `This session only` (default) / `Make default for this exercise` (writes exercise preference/policy after confirm) / `Edit prescription for future sessions` (opens target editor); optional reason note; preview `Your override: 105 kg × 5; suggestion: 107.5 kg × 5`. Save writes a session-scoped override keyed to `sessionOccurrenceId` (expires on finish/discard/restart), preserves the original recommendation and all warnings, and reports feasibility separately: if the chosen load is not owned/buildable, show `Manual target — not equipment-verified` while still allowing the athlete's choice; never silently round it or label it verified. Blanks fill only via explicit Use target; never ticks sets. Cancel zero writes; Clear override available.

### C.9 Stall and plateau review

**Entry:** explanation sheet when `repeated-stall`; Progress → Main exercises stalls/exercise history; Home strength insight repeated miss.

**Stall review sheet/section:**
- Header `Plateau review · {exercise}`; summary `3 comparable sessions missed 5 reps at 100 kg (27 Nov – 11 Dec, 14 days).`
- Evidence list with dates, prescribed target, performed sets, effort/failure, environment/setup tags; note if one session was adapted/different gym excluded.
- `What hasn't changed`: load/reps/e1RM trend; `What has`: effort/fatigue.
- Policy-based options as quiet rows/buttons (each previews effect and never auto-applies):
  - `Keep plan and review volume/recovery` (default if no hard effort/fatigue);
  - `Reduce load one step` (shows 100 → 97.5 kg if hard effort/fatigue/repeated; preview apply to next session or future prescription? default next session only; make default option with confirmation);
  - `Preview a lighter week` (existing block deload preview if eligible);
  - `Change progression rule` (opens policy sheet);
  - `Not now`.
- Explain heuristic: “A plateau is a coaching prompt based on 3 comparable misses over 14–56 days, not a diagnosis.” Provide link to progression history.
- If only 1–2 misses or improving reps, show no stall state; explain progress is slow/one off day.

### C.10 Deload recommendation and completion

**Detection/entry:** planned deload in program; risk/recovery advice; block review lighter week; repeated stalls + high fatigue may suggest `Consider deload` in explanation; never auto-applied.

**Deload recommendation sheet:** header `Consider a lighter week`; evidence bullets (hard sessions/effort/decline/attendance or planned cadence) and `This is coaching guidance, not a diagnosis.`; controls `Review deload preview` (opens existing lighter-week/preview sheet extended to show volume and optional load/effort changes), `Keep my plan`, `Adjust manually`. Preview rows per day/lift `Before 4×5 @100 → Deload 2×5 @90`; `Apply to week N` only if untouched future week; Undo; completed weeks/history never rewritten. If no deload rule configured, use default halve sets and offer `Configure deload rule` with scope.
**Deload completion:** in session recap/next target: `Deload week completed · 2×5 @90` and `Next normal session: 4×5 @102.5 (from your last normal 4×5 @100 session)` under configured `resume-progression`; alternatively `Resume at 100` under `resume-same-load`. Deload work is not used as progression evidence; clearly shown in explanation/history.

### C.11 Program/routine editor integration and repeated blocks

- **Repeated blocks:** adding the same exercise again creates a separate block with a distinct `blockId`; history/workout labels preserve block order (`Bench Press · Block 2`) and never merge repeated occurrences by name.
- **Session identity:** new workouts mint a `sessionOccurrenceId`; snapshots/overrides/context are keyed by that occurrence, so two sessions on the same date, a moved session, a backdated session, a discarded/restarted session and a repeated workout never overwrite one another.
- **Reduced session (optional):** a quiet control in session options lets the athlete explicitly mark this session `Reduced training` (optional reason `illness/travel/fatigue/other`, optional note). It stays in history/volume with a `Reduced` badge, is excluded from progression anchors, and return staging uses the last clean session. Copy states `This only records your own context; it is not a diagnosis.` Never infer illness from notes, symptoms or load.

- Day editor shows ordered **blocks** with stable identity; adding same exercise again allowed as separate block with subtitle `Repeated block`; moving/reordering works; delete block with Undo; copy day/week preserves structures (new IDs for copies; original source ids recorded only for provenance).
- Routine save from session/plan day: preserve set plan only when all sets/classes are representable and safe; if session used a complex column that cannot be saved (e.g., actual done notes), summarize what saved in confirmation/preview; routines remain session templates; copy to one-off session expands correctly.
- Plan JSON import/export: preview pending changes with adjustment report for unknown fields/invalid set plans; never silently drop; preserve old v1/v2 plan imports; exported v3 plan includes canonical set plans/TM expectations? TMs are personal and must NOT be exported in shared plan JSON (per existing shared exports exclude personal setup definitions/stamps). Export only plan structure; percentage targets reference exercise/setup expectation but athlete must set their own TM on import (explicit warning/adjustment); plan detail shows `Requires training max` until set. Routines/plan export never include personal TM values or history. Backup does include TMs (personal backup).

### C.12 Post-workout progression summary

**Finish review (before save):** existing review/draft unchanged; maybe small `Effort/notes` already. Do not show a next target before the session is saved as facts? Keep existing preview factual; no new progression write.
**Studio receipt (after save):** existing hero/summary/lifts order preserved. Each exercise row adds a compact `Next time` line:
- actionable: `Next: 100 kg × 5 (keep load)` or `Increase to 107.5 kg × 5`; tap/label `Why` opens explanation sheet (historical frozen evidence as of this workout; next planned slot date).
- held: `Next: 100 kg × 5 — held (recovery)` / `Keep plan — adapted session` / `Baseline — no next change`;
- incomplete/uncomparable: `No change suggested — session was partial/adapted` honest.
Do not auto-change program/next week; receipt shows projection "Next time" based on snapshot evidence, not persisted plan edits. Optional `Review progression` section below factual summary if athlete wants detail; no mandatory extra screen between Finish and receipt. Done button fixed remains. If no next planned slot (program horizon/end), show `End of program block — review next block` not fabricated next target. If no rep target/hold carry, omit or show duration/distance target accordingly.

### C.13 Settings and discoverability

- Settings → Training → Progression adds `Training maxes` and `Deload defaults` rows (searchable registry entries with summaries); keep existing style/step/goal/recoveryAware global controls; wording avoids jargon overload (`Progression style` kept compatible; policy labels new). No new category/route; existing settings nav/back/scroll/focus contracts preserved.
- Exercise options sheet (`js/workout/exercise-options.js`): add `Progression & history` row/section (current style + effort preference + setups + new link to policy/history), accessible from active workout and Plan editor context. Long lists of setup profiles still scroll within the sheet; no nested modal traps (hand off with managed modal stack).
- Explain terms with short inline glossaries (`RIR = reps in reserve; RPE = 10 − RIR`; `Training max = a dated working reference, not a tested 1RM`; `Top set = progression anchor; back-off sets follow`). No unexplained abbreviations in primary UI.

## D. Responsive and theme requirements

| Viewport | Required layout |
|---|---|
| **320 × 844 / 320 × 568** | Single column; set plan rows wrap role/target/actions; no horizontal page scroll; explanation sheet rows wrap; buttons full-width; numeric fields stack labels above; no clipped text at 200% root text. |
| **390 × 844** | Primary mobile reference; sheets fill width/limit height with internal scrolling; sticky footer actions safe-area padded; comparison target/previous lists align using grid that collapses. |
| **412 × 844 (Android)** | Same responsive rules, Android back/Escape, keyboard insets; bottom sheet footer above keyboard/safe-area; no fixed overlap. |
| **820 × 1180 (tablet)** | Sheets max-width ~720px centered; plan editor two-column where existing supports; explanation sheet may use two-column evidence/actions if width allows, but reading order single DOM; fixed footer inside sheet; no nested scroller. |
| **1440 × 900 (desktop)** | App shell sidebar present; sheets max-width ~720–820px centered modal with backdrop; explanation evidence can sit side-by-side but DOM order remains result → last time → why → equipment → adjustments → choices; no full-screen modal blur; background inert. |
| **Light** | Warm paper, teal action, dividers; semantic status colors; evidence/rounding text AA contrast; no low-opacity labels. |
| **Studio dark** | Warm charcoal surfaces, mint accent; existing tokens only. |
| **AMOLED / true black** | Use existing `data-theme`/palette tokens (surface/border/accent); avoid raster shadows/glows; verify contrast with `contrast:audit`/theme guard. |
| **Large/200% text** | All sheet contents reflow, disclosures and set builder rows wrap; no fixed row heights that clip; `em`/container queries; icon-only controls have accessible labels; no horizontal scrollbar; test with Playwright geometry (scrollWidth ≤ clientWidth, element bounds inside viewport). |
| **Reduced motion** | Respect system + `data-reduced-motion`; no layout animation required for sheets beyond existing; no confetti/attention looping. |

## E. Accessibility and interaction contract

- **Targets:** every interactive control ≥44×44 measured effective hit area (icon buttons, row overflow, disclosure rows, chips, numeric steppers, close, Why, Use, Set plan rows, reorder buttons); no small text-only tap targets. Full-row buttons for selectable rows where appropriate.
- **Names/roles/state:** buttons have clear accessible names including exercise/set context (`Set 2 of Bench Press: open set plan`, `Why next target for Bench Press: 107.5 kg × 5`, `Remove drop segment 1`); disclosures `aria-expanded` + `aria-controls`; selected/pressed `aria-pressed`/`aria-checked`; managed sheets `role="dialog"` with `aria-labelledby`, inert background, initial focus on sensible heading/first control, Escape/Back closes, focus returns to invoking control (or fallback heading if control gone); toast/live region announces saved/applied/error.
- **Keyboard/focus:** no drag-only reorder (Up/Down buttons); tab order follows visual order; focus visible 2px accent ring; no focus theft during live preview; numeric inputs support `inputmode`, Enter/blur commit, Escape revert without closing parent sheet; no keyboard trap except managed modal.
- **Screen-reader content:** explanation lists use semantic headings/lists; status text not color-only (states include words Held/Adapted/Baseline/Needs training max); decorative icons `aria-hidden`; chart alternatives if any data table/list; set structure summary accessible (`Drop set: parent 100kg × 8, drop 80kg × 10; counts as 1 set; not used for progression`).
- **Motion/vibration:** haptics existing only; no new attention loops; reduced motion honored.
- **Localization/format:** English only currently, sentence case; numbers use existing weight formatting/units (kg/lbs) and setters; dates local stable; units convert once at display/input boundary; no hardcoded kg in view (guard tests).
- **Errors/offline:** local save failure keeps sheet open and shows error+retry; offline works; unresolved TM/equipment states actionable; no dead controls.

## F. Copy and microcopy library (selected)

| Context | Copy |
|---|---|
| Simple target helper | `Sets and reps are all you need for a basic workout. Add a set plan when individual sets should differ.` |
| Set plan entry | `Set plan · Straight sets` / `Advanced set plan` |
| Top set helper | `Top set is the progression anchor. Back-off sets follow its percentage and support the session.` |
| Drop helper | `Drop segments count once as one working set. Each segment's weight × reps is counted once in volume. Drop sets are not used to increase your next load or set PRs by default.` |
| Rest per set | `Rest for this set. Leave Default to use the exercise setting.` |
| Tempo helper | `Tempo is eccentric-pause-concentric seconds, e.g. 3-1-2. It is a cue, not an automatic progression rule.` |
| Why hint | `Why this target?` |
| No evidence | `No comparable session yet. Today sets your baseline.` |
| Partial/adapted | `This session was partial/adapted, so it wasn't used for your next target.` |
| Recovery hold | `Progression held while recovery signals settle. Your rule and program are unchanged.` |
| Equipment block | `Requested 107.5 kg, but your equipment can't make that step. Keep the load or add a smaller step.` |
| Different gym | `Different gym profile — treated as a new baseline, not compared with your other gym.` |
| Deload | `Planned deload — follow the lighter prescription. No increase is suggested this week.` |
| Deload completion | `Deload complete. Next normal session resumes from your last clean session.` |
| Override | `Using your adjustment for this session. Your progression rule is unchanged.` |
| TM missing | `Add a training max to calculate this percentage.` |
| Baseline/no load | `Choose a starting load.` |
| Plateau | `Three comparable sessions missed the target. This is a review prompt, not a diagnosis.` |
| Suggestion action | `Use target (fills blank sets only)` |
| Summary/next-time | `Next time` / `No change suggested` / `End of block — review next block` |

## G. Prototype coverage mapping

The interactive prototype and gallery cover these screens/states:

1. Program progression overview (Simple/Advanced weekly + rule summary)
2. Advanced set builder (top set + percentage back-offs, drop/rest-pause examples)
3. Progression rule configuration (method selector + live example)
4. Training max management (list + edit/add)
5. Weekly progression preview (before/after weeks, deload)
6. Exercise progression history (timeline with held/adapted/different gym states)
7. Next-session recommendation (Train/cockpit preview with Why)
8. Explanation sheet (previous, why, equipment rounding, adjustment, choice)
9. Manual override sheet (this session vs make default)
10. Stall/plateau review sheet
11. Deload recommendation + preview (and completion note on recap/next state)
12. Workout execution in active cockpit with an advanced block and ordinary straight-set block (simple path unchanged)
13. Post-workout progression summary (receipt next-time rows)
14. Beginner/simple path comparison (simple target sheet/set plan straight sets)

The prototype uses synthetic athlete `Sam Rivera`, fictional lifts/dates, no real personal data. Screens are navigable via a compact prototype-only nav; controls are functional for representative interactions (open sheets, change method/targets, toggle theme/text scale, Use target fills blanks, override scope, apply preview/undo). Production implementation will reuse real components and satisfy all existing browser checks; prototype is not held to shipping routes/inventory until M4/M6.

## H. What must not change in Studio UX

- Four bottom destinations, Home/Train/Progress/Plans ordering, History exact record, Settings at Home gear.
- Active workout current lift/next set prominence, five-column row for ordinary sets, sticky compact band, rest dock, Finish review/Done path; no mandatory new screens between Start and Finish/Done.
- Studio tokens/typography/flat dividers/teal primary; no new framework, font, gradient, card stack, emoji chrome or marketing copy.
- No auto-log/auto-complete/auto-apply progression; suggestions are explicit.
- Existing light/dark/AMOLED, large text, 320/390/412/820/1440, reduced-motion and native Back behavior.
- Honest labels: don't show “Advanced” where only sets/reps per week edits exist; don't display percentage load without a resolved load or “Needs training max”; never present an estimate as measured.
