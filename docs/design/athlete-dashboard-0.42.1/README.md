# OpenHybrid 0.42.1 — final corrected remediation candidate

**Status:** **DRAFT — independent Codex and owner review required.** Branch
`opencode/remediation-0.42.1` (draft PR #48) from public `main`
`f2dc9a42da3a3fd538859f6a95a479787df5ae84`. Target version **0.42.1**, Android
`versionCode` **1666**, schema **v24 unchanged**. Nothing has been merged,
deployed, tagged or published. The final corrected code commit is
`7696af528957a3cea6e460019bfecd073ca54eda`, which addresses the independent
review corrections R1–R3 on top of the earlier refined candidate.

This directory is the canonical evidence index for the corrective release
authorised after owner use of the published 0.42.0 application and the
subsequent refinement pass on PR #48. It records the independent audit, defects
and corrections, A/B/C feature parity, navigation/layout/Analytics restoration,
visual comparison gallery, real-browser journeys, calculation-integrity
evidence, refined Android candidate verification and honest remaining
limitations.

## What changed in the final refinement pass

The supplied cumulative `OpenHybrid-0.42.1-refined.patch` was checked for overlap
and applied cleanly against PR #48 head `8f9750c5` (11 touched files, no
conflicts), then reviewed hunk by hunk rather than accepted blindly: the
History CSS scoping, picker/range logic, exact-date `reportRange` pass-through,
chart control restructuring and browser-script assertion changes were
inspected, and follow-up review fixes were added separately (D13–D18). The pass
delivered and verified:

1. **Compact expandable mobile category picker; persistent desktop navigation.**
   At ≤900px the current Analytics category is a large tap target that expands a
   three-column category picker at normal text; true 200% text enlarges labels to
   25.28px and reflows via a container query to 2 columns at 390px / 1 column at
   320px with no viewport font cap, keyboard arrow/Home/End navigation and
   Escape/selection focus return. At desktop all nine categories remain visible
   as a persistent segmented bar.
2. **Larger charts and clearer hierarchy.** Phone plot height increased
   116 → 178px; series selectors are underlined tabs, the legend is quieter,
   chart actions sit below the readout, and the readout uses larger figures.
3. **Simplified range controls with exact date preservation.** The primary row
   is `1W 1M 3M 6M 1Y All Custom` with a compact secondary completed-weeks
   `<select>`. Selected or anchored exact dates carry across categories and into
   the Progress hub through `reportRange`; a `Reports ↓` control focuses the
   report links.
4. **Readable Strength selections.** Exercise / Goal / Metric / Observed target
   labels and selects are aligned in a full-width grouped control (readable
   labels, 44px rows) and show the actual-rep vs estimated-1RM distinction.
5. **History refinements.** Root list prioritizes records, source badges and
   metrics wrap at 200% text, the five-item History layout is isolated to New
   five-item mode (Classic and four-tab retain the overlay), and the desktop
   list is capped to a focused 1040px column inside the shell.
6. **Restored legacy reports feel part of the same app.** Legacy blue tabs,
   sparklines and card chrome are mapped to Studio tokens; blue-tinted streak
   cards and emoji empty/streak states were replaced with a calendar icon and
   accessible pips; cards are flat with 14–16px padding; Light and AMOLED match
   the New dashboard.
7. **Review-driven corrections found while visually inspecting screenshots.**
   - Recovery metric control no longer renders as a half-width box with an
     8.6px label; all select controls share the full-row labelled pattern.
   - Data-point buttons wrap rather than clipping the final date at 320px.
   - Category picker no longer breaks labels mid-word or caps text at 200%;
     the final R3 correction gives true 2× text, accessible reflow and keyboard
     navigation (see below).
   - Chart period-detail contributing records render real labels/values instead
     of `undefined` (analytics overview row-shape mismatch fixed; a unit test
     inspects every chart point detail row across all nine areas).
   - Wide period/value tables scroll horizontally inside their disclosure
     instead of squeezing date columns into one word per line.
   - Settings search uses one clear field surface rather than a nested native
     input pill.
8. **Earlier remediation retained.** Full-width 14px-gutter New shell with
   full-bleed hero, primary History under the persistent dock, all nine
   Analytics areas, restored canonical Progress/Strength/Running/Recovery/Body
   reports inside New without switching to Classic, Home quick actions and
   classic modules, and 200% text reflow.
9. **Final independent-review corrections (R1–R3).**
   - **R1 prescription text:** workout "why" explanations never expose internal
     session/storage keys (`session:preview_active`, `ses_*`, routine/ad-hoc/
     resumed keys); genuine numeric program weeks stay visible and other
     sessions use `Program prescription — 3 × 5.` Excluded evidence rows show a
     valid date or `Undated session`, never an occurrence ID.
   - **R2 missing-data semantics:** all nine Analytics categories distinguish
     recorded zero (for example `0 kg` external volume with logged bodyweight
     working sets and `0%` adherence with due sessions), no recorded sessions,
     unknown duration (sessions exist but `Duration unknown`, never `0 min`) and
     missing observations (recovery days/weigh-ins/readings). Headline,
     comparison, chart empty state, selected-point readout, values table and
     period-detail dialog consume the same model wording; canonical accounting
     is unchanged (only period coverage wording distinguishes unrated sessions
     from missing duration).
   - **R3 picker accessibility:** removed the viewport font cap, made the
     category picker reflow accessibly at true 200% text, added keyboard
     Arrow/Home/End navigation and focus return, and fixed a 320px/200%
     support-grid overflow exposed by the same audit.

## Deliverables

| Deliverable | Record |
| --- | --- |
| Complete defect register (including final review findings) | [defect-register.md](defect-register.md) |
| Previous/current/corrected feature-parity matrix | [feature-parity-matrix.md](feature-parity-matrix.md) |
| Restored and previously inaccessible features | [feature-parity-matrix.md](feature-parity-matrix.md#restored-and-previously-inaccessible-features) |
| Navigation architecture corrections | [navigation-architecture.md](navigation-architecture.md) |
| Layout measurements before/after | [layout-measurements.md](layout-measurements.md) and [layout-measurements.json](layout-measurements.json) |
| Complete Analytics restoration report | [analytics-restoration.md](analytics-restoration.md) |
| Indexed A/B/C/D visual comparison gallery | [gallery/index.html](gallery/index.html) — 0.41.2 / released 0.42.0 / original PR #48 / final corrected 0.42.1; 248 real captures including 320–1440px, Light/Dark/AMOLED, 200% text, empty/partial/experienced states, all nine categories, picker (normal and true 200% reflow), date controls, chart interactions, detailed reports, History navigation and 28 Android WebView captures |
| Real user journey results | [user-journeys.md](user-journeys.md) |
| Calculation integrity evidence | [calculation-integrity.md](calculation-integrity.md) |
| Android candidate verification | [android-candidate.md](android-candidate.md) |
| Verification and exact-head CI results | [verification.md](verification.md) |
| Remaining limitations and unresolved defects | [remaining-limitations.md](remaining-limitations.md) |

## Visual gallery legend

- **A · 0.41.2 original** — `fb284d36`, Classic experience.
- **B · released 0.42.0** — `b9caeeae`, shipped New dashboard.
- **C · original PR #48 remediation** — `8f9750c5`, initial 0.42.1 review.
- **D · final corrected 0.42.1** — code commit `7696af52`, including final
  R1–R3 review corrections; see [`verification.md`](verification.md) and PR #48.

## Final candidate verification status

Code commit `7696af528957a3cea6e460019bfecd073ca54eda` passed local
`npm run verify` (5,011 tests), the full 104-check local Chromium inventory,
contrast/performance/tap-map audits, Android unit/lint/instrumentation, signed
upgrade with preserved athlete data (513,200-byte byte-identical mirror), Android
WebView checks (28 CDP captures, 6/6 groups) and exact-head GitHub CI checks
including security scanning and dependency review. Final exact-head results
are recorded in [`verification.md`](verification.md); the private candidate is
documented in [`android-candidate.md`](android-candidate.md).

## Stop boundary

This work is delivered as a **draft PR for independent Codex and owner review**
only. It must not be merged to `main`, deployed to Cloudflare, tagged, or
published to GitHub Releases until owner visual/functional review and separate
release approval. Physical Pixel 8 Pro acceptance and live Garmin/Health Connect
validation remain manual owner gates and are not claimed complete.
