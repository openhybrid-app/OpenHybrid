# Studio 3.0 Phase B.1 closeout — owner-approved refinements

**Owner decision:** approved with mandatory refinements; Phase B.1 closeout and
evidence remediation completed before staged production implementation
(M1–M6). PR #29 remains a prototype/design PR and is **not merged** here.

## 1. Visual refinements applied in the prototype closeout

All prototype changes are in `prototype/studio3/**` (PR #29 only); production
code is unchanged on PR #29.

| Owner requirement | Closeout action |
|---|---|
| Home: natural coaching language, retain hierarchy/visibility | Readiness copy rewritten to natural coaching language for populated, low readiness, returning, deload, rest and completed states (e.g. “You’re ready for Upper Strength. Follow today’s plan and aim for 2 reps in reserve.”). Synthetic prototype copy only; production must derive from real calculations/confidence/evidence in M2/M4. Start/Resume geometry tests retained. |
| Active: immediate complete exercise list; stripe fix; preserve logger | Added always-visible **All exercises** button in Active top bar opening an all-exercises sheet (progress per exercise, jump to any exercise). Current-set accent stripe moved to row inset with adjusted set-number padding so it no longer overlaps the number. Existing logger scenarios/controls preserved; keyboard/visibility checks strengthened. |
| Progress: reduce repeated values; specific labels; chart axes/contrast; easier inspection; pinned values not truncated; remove repetitive copy | Metric tile label made specific (“Bench e1RM”); supporting grid drops the duplicate of the currently selected metric; repeated note line removed except necessary strength estimate disclaimer; chart axes increased to 0.7rem with stronger contrast/grid, larger points and 22px invisible hit targets; pinned exercise numeric values wrap onto separate lines instead of ellipsis truncation. All six period options and analytics destinations retained. |
| Plans/Editor: remove “all visible”; consistent “program” terminology | Timeline hint now just “8 weeks” (or “16 weeks · scroll →”); “Programme/programme” replaced with “Program/program” in prototype workbench/UI; all editor/routine/schedule/progression capabilities retained. |
| Personalisation: remove colour-engine diagnostics; keep HEX; darker signature teal with white ink in light mode; simplify copy | Removed the “Original choice / derived action / text” footnote from Appearance preview; HEX picker/sheet retained; token derivation prefers a deeper saturated named light-mode action with white ink when accessible (Teal light action now dark teal + white ink; custom colours keep automatic contrasting ink); launcher-mask/themed-icon copy simplified. All controls and independent preferences retained. |
| Icons: clearer variant differentiation; distinctive Christmas/Halloween | Added original distinguishing details per variant (Studio frame, Midnight moon/stars, Arctic snowflake, Signature Teal ring, Performance Blue speed lines, Stealth chevrons) and richer original Christmas (tree/star/snowflake) and Halloween (moon/pumpkin/bat) treatments, all original inline SVG; adaptive/monochrome previews retained. |
| Seasonal: strengthen Festive; Subtle restrained; Christmas header/illustration/completion; keep defaults | Festive now increases snow count and ornament/ribbon opacity/size while Subtle stays restrained; Christmas retains visible seasonal header ribbon/brand/corner art; completion uses seasonal illustration/copy treatment; active/GPS decor still off by default, reduced motion honoured, local/device-only state, no launcher auto-change. |
| Production-only requirements | Durable autosave/session recovery, native IME/safe-area/orientation/Back, production calculation-backed recommendations, full Android alias/launcher switching, and complete Settings implementation are production implementation milestones (M1–M6), tracked in ROADMAP and destination register. |

## 2. Strengthened verification

`scripts/studio3p1-verify.mjs` now has **667 assertions** covering:

- simulated keyboard at 390×500: Log set, weight input and reps input are
  in-viewport, ≥44px, hit-tested unobstructed; decimal input updates detail and
  focus moves to reps;
- long 16-week program timeline: 16 nodes, actual horizontal scroll movement,
  every week reachable by scrolling, Earlier/Later controls scroll and return;
- rendered contrast: ordinary text ≥4.5:1, large text ≥3:1, meaningful
  non-text actions/icons/checked controls/focus ring ≥3:1 across 54 extreme
  colour/mode/surface states and all 27 screens dark+light (plus source token
  pair checks);
- 200% root text across **all 27 screens** at 390;
- landscape 844×390 and split-screen 390×420 across all 27 screens;
- structural accessibility checks across all 27 screens (accessible control
  names, unique IDs, valid aria references, named SVGs, image alt, no focusable
  aria-hidden);
- updated Home/Progress/Active/Plans/Personalisation/Icon/Seasonal/Home
  customisation coverage and the new closeout interactions.

See [VERIFICATION.md](VERIFICATION.md) for exact methods, counts, limits and
the remaining physical-device checklist.

## 3. Expanded migration register

`scripts/studio3p1-register.mjs` now emits the expanded register with, for all
129 production destinations: ID/purpose, existing navigation paths, data and
persistence dependencies, module gates, deep-link requirements, Studio
equivalent, Milestone (M2–M7), acceptance test reference, implementation
status and outstanding risk. Counts remain **129 = 114 live (4 tabs, 5 faces,
55 screens, 50 sheets) + 11 orphan + 4 alias**. Proposed additive Appearance
destinations are listed separately pending production registry compatibility
and M6 implementation.

## 4. Evidence remediation

Complete original evidence archived and verified outside Git; exhaustive
captures removed from tracked tree; curated 24-image gallery (8.02 MiB) retained
and relinked; 10 MiB budget + broken-link + generated-path checks automated;
clean-checkout baseline regeneration supported. Full detail:
[EVIDENCE_REMEDIATION.md](EVIDENCE_REMEDIATION.md).

## 5. Authorisation boundary

This closeout does not merge PR #29 and does not deploy, release, tag, change
signing or implement self-hosting. Production implementation proceeds on a
separate isolated branch/PR stacked on this prototype branch, with production
changes clearly separated from PR #29 history. It stops at genuine blockers,
material scope changes, unavoidable compatibility decisions or owner
acceptance.
